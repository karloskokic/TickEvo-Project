// sidebar.js
function logout() {
    try {
      localStorage.removeItem('token');
      localStorage.removeItem('userId');
      localStorage.removeItem('username');
    } catch (error) {
      console.log("Unable to logout: " + error);
      alert("Couldn't log out");
    }
    window.location.href = "/index.html";
}
