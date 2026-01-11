let currentTicketId;
const token = localStorage.getItem('token');
const currentUserId = localStorage.getItem('userId');
const currentUsername = localStorage.getItem('username');
let isCreator;
let ticket_data;

function loadTicketInfo() {
    const urlParams = new URLSearchParams(window.location.search);
    currentTicketId = urlParams.get('id');
    if (currentTicketId) {
        $.ajax({
            url: `/api/tickets/${currentTicketId}`,
            method: 'GET',
            headers: { 'Authorization': token },
            success: function (ticket) {
                $('#ticket-info').html(`
                            <h3>${ticket.title}</h3>
                            <p><strong>Created by:</strong> ${ticket.createdBy}</p>
                            <p><strong>Overview:</strong> ${ticket.description}</p>
                            <p><strong>Completion Stage:</strong> ${ticket.stage}</p>
                            <p><strong>Ticket Priority:</strong> ${ticket.priority}</p>
                        `);
                if (ticket.stage === 'Closed') {
                    $('#turn-info').text("This ticket has been resolved.");
                    $('#message-input, #send-button').prop('disabled', true);
                    $('#close-button').prop('disabled', true);
                } else {
                    checkTurn(ticket);
                }
                loadMessages();
            },
            error: function (xhr) {
                if (xhr.status === 401) {
                    localStorage.clear();
                    window.location.href = 'index.html';
                } else {
                    alert('An error occurred: ' + xhr.responseJSON.error);
                    window.location.href = 'index.html';
                }
            }
        });
    }
}

function checkTurn(ticket) {
    if ((ticket.stage === 'Unseen' || ticket.stage === 'Pending Review') && isCreator) {
        $('#turn-info').text("Waiting for other users to review the ticket.");
        $('#message-input, #send-button').prop('disabled', true);
    } else if (ticket.currentTurn === currentUserId) {
        $('#turn-info').text("It's your turn!");
        $('#message-input, #send-button').prop('disabled', false);
        if (isCreator) {
            $('#close-button').prop('disabled', false);
        }
    } else {
        $('#turn-info').text("Waiting for your turn...");
        $('#message-input, #send-button').prop('disabled', true);
        if (!isCreator && !ticket.queue.includes(currentUserId)) {
            joinQueue();
        }
    }
}

function joinQueue() {
    $.ajax({
        url: `/api/tickets/${currentTicketId}/join-queue`,
        method: 'POST',
        headers: { 'Authorization': token },
        success: function () {
            loadTicketInfo();
        },
        error: function (xhr) {
            console.error('Failed to join queue:', xhr.responseJSON.error);
        }
    });
}

function sendMessage() {
    const message = $('#message-input').val();
    $.ajax({
        url: `/api/tickets/${currentTicketId}/messages`,
        method: 'POST',
        headers: { 'Authorization': token },
        contentType: 'application/json',
        data: JSON.stringify({ message }),
        success: function (response) {
            $('#message-input').val('');
            loadMessages();
            if (response.stageUpdated) {
                loadTicketInfo();
            } else {
                checkTurn({ currentTurn: response.nextTurn });
            }
        },
        error: function (xhr) {
            alert('Failed to send message: ' + xhr.responseJSON.error);
        }
    });
}

function loadMessages() {
    $.ajax({
        url: `/api/tickets/${currentTicketId}/messages`,
        method: 'GET',
        headers: { 'Authorization': token },
        success: function (messages) {
            const messagesHtml = messages.map(msg =>
                `<p><strong>${msg.username}</strong>: ${msg.message}</p>`
            ).join('');
            $('#messages').html(messagesHtml);
        },
        error: function (xhr) {
            console.error('Failed to load messages:', xhr.responseJSON.error);
        }
    });
}

function closeTicket() {
    if (!isCreator) {
        alert('Only the ticket creator can close this ticket');
        return;
    }
    $.ajax({
        url: `/api/tickets/${currentTicketId}/close`,
        method: 'PUT',
        headers: { 'Authorization': token },
        success: function () {
            $('#turn-info').text("This ticket has been resolved.");
            $('#message-input, #send-button').prop('disabled', true);
            $('#close-button').prop('disabled', true);
        },
        error: function (xhr) {
            console.error('Failed to close ticket:', xhr.responseJSON.error);
        }
    });
}

$(document).ready(function () {
    if (!token) {
        window.location.href = 'index.html';
        return;
    }
    loadTicketInfo();
    setInterval(loadMessages, 5000);
    setInterval(loadTicketInfo, 5000);
});