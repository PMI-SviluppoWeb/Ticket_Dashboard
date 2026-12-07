const form = document.getElementById("form");
const input = document.getElementById("url");
const errore = document.getElementById("errore");
const annulla = document.getElementById("annulla");

window.ticketDesktop.getConfig().then(({ serverUrl }) => {
  input.value = serverUrl;
  input.focus();
  input.select();
});

annulla.addEventListener("click", () => window.close());

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  errore.textContent = "";

  const risultato = await window.ticketDesktop.setServerUrl(input.value);
  if (!risultato.ok) {
    errore.textContent = risultato.error;
  }
});
