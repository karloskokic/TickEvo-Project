function loadUserProfileShop() {
    const token = localStorage.getItem('token');
    const userId = localStorage.getItem('userId');

    if (!token || !userId) {
        window.location.href = 'index.html';
        return;
    }

    $.ajax({
        url: `/api/users/${userId}`,
        method: 'GET',
        headers: { 'Authorization': token },
        success: function (userData) {
            // get the username element
            const usernameSpan = $('#username-span');

            // remove any existing color classes
            usernameSpan.removeClass(function (index, className) {
                return (className.match(/(^|\s)name-\S+/g) || []).join(' ');
            });

            // add the appropriate color class if it exists
            if (userData.nameColor && userData.nameColor.startsWith('name-')) {
                usernameSpan.addClass(userData.nameColor);
            }

            const nameElements = document.querySelectorAll('.mb-2[class*="name-"]');
            nameElements.forEach(element => {
                element.textContent = userData.username;
            });
            // update user info
            usernameSpan.text(userData.username);
            $('#user-exp').text(`${userData.exp}/100 EXP`);
            $('#exp-progress').css('width', `${Math.min(userData.exp, 100)}%`);
            $('#exp-progress-text').text(`${userData.exp}%`);
            $('#token-count').text(userData.ticketTokens);
            $('#tickets-created').text(userData.ticketsCreated || 0);
            $('#tickets-solved').text(userData.ticketsSolved || 0);

            // update rank and exp display based on experience
            let rank = "Newbie";
            let maxExp = 100;

            if (userData.exp >= 500) {
                rank = "Expert";
                maxExp = 500;
            } else if (userData.exp >= 300) {
                rank = "Advanced";
                maxExp = 500;
            } else if (userData.exp >= 100) {
                rank = "Intermediate";
                maxExp = 300;
            }
            // update rank display
            $('#user-rank').text(rank + " ");
            // update exp text with appropriate max value
            $('#user-exp').text(`${userData.exp}/${maxExp} EXP`);
            // calculate progress percentage correctly (capped at 100%)
            const progressPercentage = Math.min(((userData.exp % maxExp) / maxExp) * 100, 100);
            // update progress bar width and text
            $('#exp-progress').css('width', `${progressPercentage}%`);
            $('#exp-progress-text').text(`${Math.round(progressPercentage)}%`);

            // update badges based on user data
            if (userData.badges && userData.badges.length > 0) {
                for (let i = 0; i < userData.badges.length; i++) {
                    const badgeId = `#badge${i + 1}`;
                    const badgeImg = $(badgeId).find('img');

                    if (userData.badges[i] === true) {
                        // badge is unlocked
                        badgeImg.attr('src', `badges/badge${i + 1}.png`);
                        badgeImg.attr('data-unlocked', 'true');
                    } else {
                        // Badge is locked
                        badgeImg.attr('src', 'badges/lock.png');
                        badgeImg.attr('data-unlocked', 'false');
                    }
                }
            }

            // initialize tooltips
            var tooltipTriggerList = [].slice.call(document.querySelectorAll('[data-bs-toggle="tooltip"]'));
            var tooltipList = tooltipTriggerList.map(function (tooltipTriggerEl) {
                return new bootstrap.Tooltip(tooltipTriggerEl);
            });
            document.body.classList.remove('loading');
        },
        error: function (xhr) {
            console.error('Failed to load user profile:', xhr.responseJSON.error);
        }
    });

}

function buyColor(color) {
    const token = localStorage.getItem('token');

    if (!token) {
        window.location.href = 'index.html';
        return;
    }

    $.ajax({
        url: '/api/purchase/namecolor',
        method: 'POST',
        headers: { 'Authorization': token },
        contentType: 'application/json',
        data: JSON.stringify({ color }),
        success: function (response) {
            alert('Color purchased successfully!');
            loadUserProfileShop();
        },
        error: function (xhr) {
            alert('Failed to purchase color: ' + xhr.responseJSON.error);
        }
    });
}

$(document).ready(function () {
    loadUserProfileShop();
    setTimeout(function() {
        document.body.classList.add('loaded');
      }, 100);
    // refresh data periodically
    setInterval(loadUserProfileShop(), 30000);
});