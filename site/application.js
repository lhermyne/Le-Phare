const dialog = document.querySelector('#application');
const alerts = document.querySelector('#alerts');
const status = document.querySelector('#status-alert');
const install = document.querySelector('#install');
const guide = document.querySelector('#guide');
const installation = document.querySelector('#installation');
const standalone = matchMedia('(display-mode: standalone)');
let promptEvent;
let subscription;
let loading;

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(console.error);
}

function refreshInstall() {
  installation.hidden = standalone.matches || navigator.standalone === true;
  install.hidden = !promptEvent;
  guide.hidden = Boolean(promptEvent);
}

window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  promptEvent = event;
  refreshInstall();
});

window.addEventListener('appinstalled', () => {
  installation.hidden = true;
});

install.onclick = async () => {
  const event = promptEvent;
  promptEvent = null;
  refreshInstall();
  await event.prompt();
  if ((await event.userChoice).outcome === 'accepted') installation.hidden = true;
};

function refreshAlerts() {
  alerts.disabled = false;
  alerts.textContent = subscription.optedIn ? 'Désactiver les alertes' : 'Activer les alertes';
  status.textContent = subscription.optedIn
    ? 'Alertes activées sur cet appareil.'
    : 'Envoi par OneSignal. Tu peux te désabonner ici à tout moment.';
}

/** Charge le service uniquement à l’ouverture des préférences. */
async function connect() {
  const response = await fetch('./push-config.json', {cache: 'no-store'});
  const {appId} = await response.json();
  if (!appId) {
    alerts.hidden = true;
    status.textContent = 'Les alertes de parution seront bientôt disponibles.';
    return;
  }

  const script = document.createElement('script');
  script.src = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
  await new Promise((resolve, reject) => {
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });

  const sdk = window.OneSignal;
  const scope = new URL('./push/', document.baseURI).pathname;
  await sdk.init({
    appId,
    serviceWorkerPath: scope.slice(1) + 'OneSignalSDKWorker.js',
    serviceWorkerParam: {scope},
    notifyButton: {enable: false},
    welcomeNotification: {disable: true}
  });
  subscription = sdk.User.PushSubscription;
  subscription.addEventListener('change', refreshAlerts);
  refreshAlerts();
}

document.querySelector('#preferences').onclick = () => {
  refreshInstall();
  dialog.showModal();
  if (!('PushManager' in window && 'Notification' in window)) {
    alerts.hidden = true;
    status.textContent = 'Alertes indisponibles dans ce navigateur. Sur iPhone, ouvre Le Phare depuis l’écran d’accueil.';
    return;
  }
  if (!loading) {
    status.textContent = 'Vérification des alertes…';
    loading = connect().catch(() => {
      loading = null;
      status.textContent = 'Service inaccessible. Vérifie la connexion et les protections du navigateur puis rouvre ce menu.';
    });
  }
};

alerts.onclick = async () => {
  alerts.disabled = true;
  try {
    if (subscription.optedIn) {
      await subscription.optOut();
    } else {
      await subscription.optIn();
    }
    refreshAlerts();
    if (Notification.permission === 'denied') {
      status.textContent = 'Autorise les notifications du site dans les réglages du navigateur.';
    }
  } catch {
    alerts.disabled = false;
    status.textContent = 'Modification impossible. Vérifie les autorisations de notification.';
  }
};
