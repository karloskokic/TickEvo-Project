// load tickets
function loadTickets() {
  const token = localStorage.getItem('token');
  if (!token) {
    window.location.href = 'index.html';
    return;
  }

  // First, check for expired tickets and update them
  checkExpiredTickets(token, function() {
    // Then load the tickets as usual
    $.ajax({
      url: '/api/tickets',
      method: 'GET',
      headers: { 'Authorization': token },
      success: function (tickets) {
        const ticketList = $('#ticket-list');
        ticketList.empty();
        tickets.forEach((ticket, index) => {
          if (ticket.createdId !== "") {
            let priorityClass = '';
            let priorityIcon = '';
            let badgeClass = '';
            
            // Set styling based on priority
            if (ticket.priority === 'High Priority') {
              priorityClass = 'ticket-high';
              priorityIcon = '<img src="css/high_priority.png" alt="High Priority" class="me-2" style="width: 24px; height: 24px;">';
            } else if (ticket.priority === 'TimeBomb') {
              priorityClass = 'ticket-bomb';
              priorityIcon = '<img src="css/bomb.png" alt="TimeBomb" class="me-2" style="width: 24px; height: 24px;">';
            }
            
            // Set badge class based on ticket stage
            if (ticket.stage === 'Unseen') {
              badgeClass = 'bg-primary';
            } else if (ticket.stage === 'Pending Review') {
              badgeClass = 'bg-warning';
            } else if (ticket.stage === 'In Progress') {
              badgeClass = 'bg-success';
            }
            
            const ticketItem = $(`
              <li class="${priorityClass} list-group-item d-flex justify-content-between align-items-center">
                <a href="ticket-chat.html?id=${ticket.id}" class="text-decoration-none d-flex align-items-center">
                  ${priorityIcon}${ticket.title} - <span class="badge ${badgeClass} ms-2 me-2">${ticket.stage}</span>(Priority: ${ticket.priority})
                </a>
                <small class="text-muted">Author: ${ticket.createdBy}</small>
              </li>
            `);
            
            ticketList.append(ticketItem);
            
            setTimeout(() => {
              ticketItem.addClass('visible');
            }, 50 + (index * 30));
          }
        });
      },
      error: function (xhr) {
        if (xhr.status === 401) {
          localStorage.clear();
          window.location.href = 'index.html';
        } else {
          alert('An error occurred: ' + xhr.responseJSON.error);
        }
      }
    });
  });
}

// check for expired tickets and update them
function checkExpiredTickets(token, callback) {
  $.ajax({
    url: '/api/check-expired-tickets',
    method: 'POST',
    headers: { 'Authorization': token },
    success: function (response) {
      console.log('Expired tickets processed:', response);
      callback();
    },
    error: function (xhr) {
      console.error('Error checking expired tickets:', xhr.responseJSON?.error);
      // continue loading tickets even if this fails
      callback();
    }
  });
}

$(document).ready(function () {
  loadTickets();
  // refresh data periodically
  setInterval(loadTickets, 10000);
});