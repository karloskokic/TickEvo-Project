const express = require('express');
const admin = require('firebase-admin');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcrypt');
/*const redis = require('redis'); // NEED ADDITIONAL SET UP LATER FOR SESSION CHECK
const redisClient = redis.createClient();*/
const app = express();
const port = 8000;

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// init Firebase admin SDK
const serviceAccount = require('./tickevo-ticket-evolution-firebase-adminsdk-fbsvc-11f63feb33.json');
admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

const db = admin.firestore();

// JWT secret key
const JWT_SECRET = '70724d8d89b3766b4b45cf61838142419d7ab90c7f6556577e94bbb9fa03a1fdad18cf5c8d27bcfe250eac323b5a7de9d9d4d60d68f0d2052b2b96a15b41a15b78697fb61f6810d3b37662bd0e194dd2da4d94de45268c1172ffc4950cc560b123cd9f4d5524995b2922bed0b3eda3389dce26e627b6bd34d80220534f4123a514bbc50ca21ebe66e27bc8b7facf8654eaa97e6c56e1af2d9c972072cd4a0a46431713470b463cfd12c54ee84ae0fb8dc99eb543ea29db38ca7bfd1f821b1919558f5dc8a7a6e9967cbc822dcd5f2c727217dbfe606726741ebd0b1c543ad12b762e9560a4951d0fdcd10c63c76b72efb76c4a26fca66ddadcad9c105748f59e';

// middleware to verify JWT token
const verifyToken = (req, res, next) => {
  const token = req.headers['authorization'];
  if (!token) return res.status(403).json({ error: 'No token provided' });
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return res.status(401).json({ error: 'Unauthorized' });
    req.userId = decoded.userId;
    next();
  });
};

// login endpoint
app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const userDoc = await db.collection('users').where('username', '==', username).get();
    if (userDoc.empty) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const user = userDoc.docs[0].data();
    const passwordMatch = await bcrypt.compare(password, user.password);
    if (!passwordMatch) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const userId = userDoc.docs[0].id;
    const token = jwt.sign({ userId }, JWT_SECRET, { expiresIn: '1h' });
    res.json({ token, userId, username: user.username });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// signup endpoint
app.post('/api/signup', async (req, res) => {
  const { username, password } = req.body;
  try {
    const userDoc = await db.collection('users').where('username', '==', username).get();
    if (!userDoc.empty) {
      return res.status(400).json({ error: 'Username already exists' });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await db.collection('users').add({
      username,
      password: hashedPassword,
      exp: 0,
      ticketTokens: 0,
      badges: [true, false, false, false, false, false],
      nameColor: "white",
      ticketTokens: 100,
      ticketsCreated: 0,
      ticketsSolved: 0,
      specialTicketsSolved: 0
    });
    res.json({ success: true, userId: newUser.id });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// create a ticket endpoint
app.post('/api/create-ticket', verifyToken, async (req, res) => {
  const { title, description, priority } = req.body;
  try {
    // begin transaction to ensure atomic operations
    const newTicketId = await db.runTransaction(async (transaction) => {
      const userRef = db.collection('users').doc(req.userId);
      const userDoc = await transaction.get(userRef);

      if (!userDoc.exists) {
        throw new Error('User not found');
      }

      const userData = userDoc.data();
      let tokenCost = 0;

      // calculate token cost based on priority
      if (priority === 'High Priority') {
        tokenCost = 25;
      } else if (priority === 'TimeBomb') {
        tokenCost = 50;
      }

      // check if user has enough tokens
      if (userData.ticketTokens < tokenCost) {
        throw new Error(`Not enough tokens. You need ${tokenCost} tokens for ${priority} priority.`);
      }

      // deduct tokens, increment ticketsCreated, and add 30 EXP
      transaction.update(userRef, {
        ticketTokens: userData.ticketTokens - tokenCost,
        ticketsCreated: (userData.ticketsCreated || 0) + 1,
        exp: (userData.exp || 0) + 30 // Add 30 EXP for creating a ticket
      });

      // get username for ticket creation
      const username = userData.username;

      // create the ticket
      const newTicketRef = db.collection('tickets').doc();
      transaction.set(newTicketRef, {
        title,
        description,
        createdBy: username,
        createdId: req.userId,
        creationDate: admin.firestore.FieldValue.serverTimestamp(),
        lastUpdateDate: admin.firestore.FieldValue.serverTimestamp(),
        stage: 'Unseen', // Unseen by def
        priority: priority || 'Normal Priority', // Normal Priority by def
        currentTurn: null, // no one's turn by def
        queue: [], // empty turn que by def
        viewedBy: [req.userId],
        solvedId: '' // initialize empty solvedId
      });

      return newTicketRef.id;
    });

    res.json({ success: true, ticketId: newTicketId });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// check and update badges
async function updateUserBadges(userId, transaction) {
  const userRef = db.collection('users').doc(userId);
  const userDoc = await transaction.get(userRef);

  if (!userDoc.exists) return;

  const userData = userDoc.data();
  const badges = userData.badges || [true, false, false, false, false, false];

  // check conditions for each badge
  // Badge 1 (Helper) is already given at signup

  // Badge 2: Lurker - resolved 5 tickets
  if (!badges[1] && (userData.ticketsSolved || 0) >= 5) {
    badges[1] = true;
  }

  // Badge 3: Analyst - resolved 10 tickets
  if (!badges[2] && (userData.ticketsSolved || 0) >= 10) {
    badges[2] = true;
  }

  // Badge 4: Detective - resolved 20 tickets
  if (!badges[3] && (userData.ticketsSolved || 0) >= 20) {
    badges[3] = true;
  }

  // Badge 5: Sniper - resolved 5 "High Priority" tickets
  if (!badges[4] && (userData.highPriorityTicketsSolved || 0) >= 5) {
    badges[4] = true;
  }

  // Badge 6: Bomb Expert - resolved 5 "TimeBomb" tickets
  if (!badges[5] && (userData.timeBombTicketsSolved || 0) >= 5) {
    badges[5] = true;
  }

  // update badges if any changed
  if (JSON.stringify(badges) !== JSON.stringify(userData.badges)) {
    transaction.update(userRef, { badges: badges });
  }
}

// close ticket endpoint
app.put('/api/tickets/:ticketId/close', verifyToken, async (req, res) => {
  const ticketId = req.params.ticketId;

  try {
    await db.runTransaction(async (transaction) => {
      const ticketRef = db.collection('tickets').doc(ticketId);
      const ticketDoc = await transaction.get(ticketRef);

      if (!ticketDoc.exists) {
        throw new Error('Ticket not found');
      }

      const ticketData = ticketDoc.data();

      // only the creator can close the ticket
      if (ticketData.createdId !== req.userId) {
        throw new Error('Only the ticket creator can close this ticket');
      }

      // get the last message to determine who solved the ticket
      const messagesSnapshot = await db.collection('tickets').doc(ticketId).collection('messages')
        .orderBy('timestamp', 'desc')
        .limit(1)
        .get();

      let solvedId = '';
      if (!messagesSnapshot.empty) {
        const lastMessage = messagesSnapshot.docs[0].data();
        // if the last message is not from the creator, they solved it
        if (lastMessage.userId !== ticketData.createdId) {
          solvedId = lastMessage.userId;
        }
      }

      // update ticket status
      transaction.update(ticketRef, {
        stage: 'Closed',
        lastUpdateDate: admin.firestore.FieldValue.serverTimestamp(),
        solvedId: solvedId
      });

      // If someone solved the ticket, update their stats
      if (solvedId) {
        const solverRef = db.collection('users').doc(solvedId);
        const solverDoc = await transaction.get(solverRef);

        if (solverDoc.exists) {
          const solverData = solverDoc.data();
          let expGain = 50;
          let tokenGain = 10;
          let updateData = {
            ticketsSolved: (solverData.ticketsSolved || 0) + 1
          };

          // different rewards based on priority
          if (ticketData.priority === 'High Priority') {
            expGain = 75;
            tokenGain = 25;
            updateData.highPriorityTicketsSolved = (solverData.highPriorityTicketsSolved || 0) + 1;
          } else if (ticketData.priority === 'TimeBomb') {
            expGain = 125;
            tokenGain = 60;
            updateData.timeBombTicketsSolved = (solverData.timeBombTicketsSolved || 0) + 1;
          }

          updateData.exp = (solverData.exp || 0) + expGain;
          updateData.ticketTokens = (solverData.ticketTokens || 0) + tokenGain;

          transaction.update(solverRef, updateData);
          await updateUserBadges(solvedId, transaction);
        }
      }
    });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// get all tickets
app.get('/api/tickets', verifyToken, async (req, res) => {
  try {
    const ticketsSnapshot = await db.collection('tickets')
      .where('stage', '!=', 'Closed')
      .get();

    const tickets = ticketsSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
      creationDate: doc.data().creationDate?.toDate()
    }));

    // priority order mapping
    const priorityOrder = {
      'TimeBomb': 0,
      'High Priority': 1,
      'Normal Priority': 2
    };

    tickets.sort((a, b) => {
      // use the priorityOrder mapping or default to 2 if priority not found
      const aPriority = priorityOrder[a.priority] !== undefined ? priorityOrder[a.priority] : 2;
      const bPriority = priorityOrder[b.priority] !== undefined ? priorityOrder[b.priority] : 2;

      // first sort by priority tier
      if (aPriority !== bPriority) {
        return aPriority - bPriority;
      }

      // then sort by creation date (older first)
      return a.creationDate - b.creationDate;
    });

    res.json(tickets);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// get a specific ticket
app.get('/api/tickets/:ticketId', verifyToken, async (req, res) => {
  try {
    const ticketRef = db.collection('tickets').doc(req.params.ticketId);
    const ticketDoc = await ticketRef.get();
    if (!ticketDoc.exists) {
      return res.status(404).json({ error: 'Ticket not found' });
    }
    let ticket = ticketDoc.data();
    ticket.id = ticketDoc.id;

    const currentTime = admin.firestore.Timestamp.now();
    const timeDiff = currentTime.seconds - ticket.lastUpdateDate.seconds;

    // add user to viewedBy array if not already present
    if (!ticket.viewedBy || !ticket.viewedBy.includes(req.userId)) {
      await ticketRef.update({
        viewedBy: admin.firestore.FieldValue.arrayUnion(req.userId)
      });
      ticket.viewedBy = ticket.viewedBy ? [...ticket.viewedBy, req.userId] : [req.userId];
    }

    // add creator to queue if ticket is not in Unseen or Pending Review stages and not already present, or other users if not already present
    if ((ticket.createdId === req.userId && ticket.stage !== "Unseen" && ticket.stage !== "Pending Review" && !ticket.queue.includes(req.userId))
      || (ticket.createdId !== req.userId && !ticket.queue.includes(req.userId))) {
      ticket.queue.push(req.userId);
      await ticketRef.update({ queue: ticket.queue });
    }

    // reset turn after 1 minute of inactivity
    if (timeDiff > 60 && ticket.currentTurn) {
      let queue = ticket.queue || [];
      let nextTurn = null;

      if (queue.length > 0) {
        nextTurn = queue.shift();
        queue.push(nextTurn);
      }

      await ticketRef.update({
        currentTurn: nextTurn,
        queue: queue,
        lastUpdateDate: currentTime
      });

      ticket.currentTurn = nextTurn;
      ticket.queue = queue;
      ticket.lastUpdateDate = currentTime;
    }

    // set turn if not set
    if (!ticket.currentTurn && ticket.queue.length > 0) {
      ticket.currentTurn = ticket.queue[0];
      await ticketRef.update({ currentTurn: ticket.currentTurn });
    }

    // update stage if necessary and viewer is not the creator
    if (ticket.stage === 'Unseen' && ticket.createdId !== req.userId) {
      await ticketRef.update({
        stage: 'Pending Review',
        lastUpdateDate: currentTime
      });
      ticket.stage = 'Pending Review';
    }

    res.json(ticket);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// join ticket queue
app.post('/api/tickets/:ticketId/join-queue', verifyToken, async (req, res) => {
  try {
    const ticketRef = db.collection('tickets').doc(req.params.ticketId);
    await db.runTransaction(async (transaction) => {
      const ticketDoc = await transaction.get(ticketRef);
      if (!ticketDoc.exists) {
        throw new Error('Ticket not found');
      }
      const ticketData = ticketDoc.data();
      let queue = ticketData.queue || [];
      if (!queue.includes(req.userId) && req.userId !== ticketData.createdId) {
        queue.push(req.userId);
        if (!ticketData.currentTurn) {
          transaction.update(ticketRef, { queue, currentTurn: req.userId });
        } else {
          transaction.update(ticketRef, { queue });
        }
      }
    });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// send a message in a ticket's chat
app.post('/api/tickets/:ticketId/messages', verifyToken, async (req, res) => {
  const { message } = req.body;
  const ticketId = req.params.ticketId;
  try {
    const ticketRef = db.collection('tickets').doc(ticketId);

    await db.runTransaction(async (transaction) => {
      const ticketDoc = await transaction.get(ticketRef);
      if (!ticketDoc.exists) {
        throw new Error('Ticket not found');
      }
      const ticketData = ticketDoc.data();

      // disallow sending message if it's not the user's turn or for the creator in Unseen or Pending Review stages
      if (ticketData.currentTurn !== req.userId ||
        (ticketData.createdId === req.userId &&
          (ticketData.stage === 'Unseen' || ticketData.stage === 'Pending Review'))) {
        throw new Error('Not allowed to send message');
      }

      const userDoc = await db.collection('users').doc(req.userId).get();
      const username = userDoc.data().username;

      // add message
      const messageRef = ticketRef.collection('messages').doc();
      transaction.set(messageRef, {
        userId: req.userId,
        username: username,
        message,
        timestamp: admin.firestore.FieldValue.serverTimestamp()
      });

      // update stage if necessary
      if (ticketData.stage === 'Pending Review' && ticketData.createdId !== req.userId) {
        transaction.update(ticketRef, {
          stage: 'In Progress',
          lastUpdateDate: admin.firestore.FieldValue.serverTimestamp()
        });
      }

      // update turn
      let queue = ticketData.queue || [];
      queue = queue.filter(id => id !== req.userId); // exclude the current user
      let nextTurn = null;

      if (queue.length > 0) {
        // filter queue to only include users who have viewed the ticket
        queue = queue.filter(id => ticketData.viewedBy.includes(id));
        if (queue.length > 0) {
          nextTurn = queue[0];
        }
      }

      if (!nextTurn || queue.length === 0) {
        // if queue is empty or no viewers are in queue, add all users who have viewed the ticket
        const allUsers = await db.collection('users').get();
        queue = allUsers.docs
          .filter(doc => doc.data().username !== '') // exclude skeleton (empty) users
          .map(doc => doc.id)
          .filter(id => id !== req.userId && ticketData.viewedBy.includes(id));
        if (queue.length > 0) {
          nextTurn = queue[0];
        }
      }

      transaction.update(ticketRef, {
        currentTurn: nextTurn,
        queue: queue,
        lastUpdateDate: admin.firestore.FieldValue.serverTimestamp()
      });
    });

    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// get chat messages for a specific ticket
app.get('/api/tickets/:ticketId/messages', verifyToken, async (req, res) => {
  try {
    const messagesSnapshot = await db.collection('tickets').doc(req.params.ticketId).collection('messages')
      .orderBy('timestamp', 'asc') // ascending order
      .get();
    const messages = messagesSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    res.json(messages);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// get user profile
app.get('/api/users/:userId', verifyToken, async (req, res) => {
  try {
    const userDoc = await db.collection('users').doc(req.params.userId).get();

    if (!userDoc.exists) {
      return res.status(404).json({ error: 'User not found' });
    }

    const userData = userDoc.data();
    // Remove sensitive information
    delete userData.password;

    res.json(userData);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// purchase name color endpoint
app.post('/api/purchase/namecolor', verifyToken, async (req, res) => {
  const { color } = req.body;
  let cost = 0;
  let cssClass = '';

  // determine cost and CSS class based on color name
  switch (color) {
    case 'white':
      cost = 20;
      cssClass = 'name-white';
      break;
    case 'rainbow':
      cost = 250;
      cssClass = 'name-rainbow';
      break;
    case 'red':
    case 'orange':
    case 'yellow':
    case 'green':
    case 'cyan':
    case 'blue':
    case 'darkblue':
    case 'purple':
    case 'pink':
    case 'black':
      cost = 50;
      cssClass = `name-${colorName}`;
      break;
    default:
      return res.status(400).json({ error: 'Invalid color selection' });
  }

  try {
    await db.runTransaction(async (transaction) => {
      const userRef = db.collection('users').doc(req.userId);
      const userDoc = await transaction.get(userRef);

      if (!userDoc.exists) {
        throw new Error('User not found');
      }

      const userData = userDoc.data();

      // check if user has enough tokens
      if (userData.ticketTokens < cost) {
        throw new Error(`Not enough tokens. You need ${cost} tokens to purchase this color.`);
      }

      // update user's nameColor, deduct tokens, and add 20 EXP
      transaction.update(userRef, {
        nameColor: cssClass,  // store the full CSS class name
        ticketTokens: userData.ticketTokens - cost,
        exp: (userData.exp || 0) + 20  // add 20 EXP for purchasing a color
      });
    });

    res.json({ success: true, message: 'Color purchased successfully! You gained 20 EXP.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// get leaderboard data endpoint
app.get('/api/leaderboard', verifyToken, async (req, res) => {
  try {
    const usersSnapshot = await db.collection('users')
      .orderBy('exp', 'desc')
      .get();

    const leaderboardData = usersSnapshot.docs
      .filter(doc => {
        const userData = doc.data();
        return userData.username && userData.username !== "";
      })
      .map((doc, index) => {
        const userData = doc.data();
        
        // calculate rank name based on exp thresholds
        let rankName = "Newbie";
        if (userData.exp >= 500) rankName = "Expert";
        else if (userData.exp >= 300) rankName = "Advanced";
        else if (userData.exp >= 100) rankName = "Intermediate";

        return {
          rank: index + 1,
          username: userData.username,
          exp: userData.exp || 0,
          rankName: rankName
        };
      });

    res.json(leaderboardData);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// check and update expired tickets
app.post('/api/check-expired-tickets', verifyToken, async (req, res) => {
  try {
    const now = admin.firestore.Timestamp.now();
    const twoMinutesAgo = admin.firestore.Timestamp.fromMillis(
      now.toMillis() - (2 * 60 * 1000) // 2 minutes in milliseconds
    );
    
    // process High Priority tickets
    const highPrioritySnapshot = await db.collection('tickets')
      .where('priority', '==', 'High Priority')
      .where('creationDate', '<=', twoMinutesAgo)
      .where('stage', '!=', 'Closed')
      .get();
    
    // update High Priority tickets to Normal Priority
    const highPriorityBatch = db.batch();
    highPrioritySnapshot.docs.forEach(doc => {
      highPriorityBatch.update(doc.ref, {
        priority: 'Normal Priority',
        lastUpdateDate: now
      });
    });
    
    if (highPrioritySnapshot.size > 0) {
      await highPriorityBatch.commit();
    }
    
    // process TimeBomb tickets
    const timeBombSnapshot = await db.collection('tickets')
      .where('priority', '==', 'TimeBomb')
      .where('creationDate', '<=', twoMinutesAgo)
      .where('stage', '!=', 'Closed')
      .get();
    
    // delete TimeBomb tickets
    const timeBombBatch = db.batch();
    timeBombSnapshot.docs.forEach(doc => {
      timeBombBatch.delete(doc.ref);
    });
    
    if (timeBombSnapshot.size > 0) {
      await timeBombBatch.commit();
    }
    
    res.json({
      highPriorityUpdated: highPrioritySnapshot.size,
      timeBombDeleted: timeBombSnapshot.size
    });
  } catch (error) {
    console.error('Error checking expired tickets:', error);
    res.status(500).json({ error: error.message });
  }
});

// start server
app.listen(port, () => {
  console.log(`TickEvo server running on port ${port}`);
});