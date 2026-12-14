(function (global) {
  var config = {
    eventsEnabled: false
  };
  global.REMEMBER_EVENTS = config;

  function previewDemo() {
    var demo = global.RememberEventDemo;
    if (!demo || typeof demo.allows !== 'function' || !global.location) return false;
    return demo.allows(global.location.hostname, global.location.search) === true;
  }

  function mountEventsLink() {
    var link = document.getElementById('eventsMenuLink');
    var card = document.getElementById('eventsDashboardCard');
    if (link) link.hidden = config.eventsEnabled !== true;
    if (card) card.hidden = previewDemo() !== true;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountEventsLink);
  } else {
    mountEventsLink();
  }
})(window);
