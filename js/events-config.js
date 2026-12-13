(function (global) {
  var config = {
    eventsEnabled: false
  };
  global.REMEMBER_EVENTS = config;

  function mountEventsLink() {
    var link = document.getElementById('eventsMenuLink');
    if (!link) return;
    link.hidden = config.eventsEnabled !== true;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountEventsLink);
  } else {
    mountEventsLink();
  }
})(window);
