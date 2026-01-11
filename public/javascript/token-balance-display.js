$(document).ready(function() {
  const token = localStorage.getItem('token');
  const userId = localStorage.getItem('userId');
  
  // fetch and display user's token balance
  $.ajax({
    url: `/api/users/${userId}`,
    method: 'GET',
    headers: { 'Authorization': token },
    success: function(userData) {
      $('#current-tokens').text(userData.ticketTokens);
    },
    error: function(xhr) {
      console.error('Failed to load user data:', xhr.responseJSON.error);
    }
  });
  
  // event listener to priority dropdown to show token cost
  $('#ticket-priority').change(function() {
    const priority = $(this).val();
    let tokenCost = 0;
    
    if (priority === 'High Priority') {
      tokenCost = 25;
    } else if (priority === 'TimeBomb') {
      tokenCost = 50;
    }
    
    $('#priorityHelp').text(`This priority will cost ${tokenCost} tokens.`);
  });
});