const server = document.getElementById("server");
const riprova = document.getElementById("riprova");
const cambia = document.getElementById("cambia");

window.ticketDesktop.getConfig().then(({ serverUrl }) => {
  server.textContent = serverUrl;
});

riprova.addEventListener("click", () => window.ticketDesktop.retry());
cambia.addEventListener("click", () => window.ticketDesktop.openSettings());
