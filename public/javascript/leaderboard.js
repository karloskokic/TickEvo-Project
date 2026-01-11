document.addEventListener('DOMContentLoaded', function() {
    loadLeaderboard();
    
    // Add event listener for the back button
    const backButton = document.querySelector('a[href="ticket-list.html"]');
    if (backButton) {
      backButton.addEventListener('click', function() {
        window.location.href = 'ticket-list.html';
      });
    }
  });
  
  function loadLeaderboard() {
    const token = localStorage.getItem('token');
    
    if (!token) {
      window.location.href = 'index.html';
      return;
    }
    
    // fetch leaderboard data from the API
    fetch('/api/leaderboard', {
      method: 'GET',
      headers: {
        'Authorization': token
      }
    })
    .then(response => {
      if (!response.ok) {
        throw new Error('Failed to load leaderboard');
      }
      return response.json();
    })
    .then(data => {
      displayLeaderboard(data);
    })
    .catch(error => {
      console.error('Error loading leaderboard:', error);
      alert('Failed to load leaderboard data');
    });
  }
  
  function displayLeaderboard(leaderboardData) {
    const leaderboardTable = document.querySelector('#leaderboard-body');
    
    if (!leaderboardTable) {
      console.error('Leaderboard table element not found');
      return;
    }
    
    // clear existing table content except the header row
    while (leaderboardTable.rows.length > 1) {
      leaderboardTable.deleteRow(1);
    }
    
    // Add data rows
    leaderboardData.forEach(entry => {
      const row = leaderboardTable.insertRow();
      
      // Add rank cell
      const rankCell = row.insertCell();
      rankCell.textContent = entry.rank;
      
      // Add username cell
      const usernameCell = row.insertCell();
      usernameCell.textContent = entry.username;
      
      // Add exp cell
      const expCell = row.insertCell();
      expCell.textContent = entry.exp;
    });
  }
  