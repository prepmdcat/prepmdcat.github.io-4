/* PrepMDCAT startup bridge.
 * This is a classic script so a failed ES module import is caught and shown
 * instead of leaving the static HTML splash on screen indefinitely.
 */
(function () {
  var bootFinished = false;
  var appRoot = function () { return document.getElementById("app"); };

  function showError(error) {
    if (bootFinished) return;
    bootFinished = true;
    var root = appRoot();
    if (!root) return;
    var detail = error && (error.stack || error.message) ? (error.stack || error.message) : String(error || "Unknown startup error");
    root.innerHTML = `
      <main class="prepm-startup-error">
        <section class="prepm-startup-error-card">
          <p><b>PREPMDCAT · STARTUP DIAGNOSTIC</b></p>
          <h1>PrepMDCAT could not start</h1>
          <p>The application JavaScript could not finish loading. This screen shows the detected error so the page does not remain on a permanent spinner.</p>
          <p><b>Detected error:</b><br><code id="prepm-boot-error-detail"></code></p>
          <ol>
            <li>Keep the full project folder together, including <code>js</code>, <code>src</code>, <code>css</code> and <code>assets</code>.</li>
            <li>Check that the browser has internet access for Firebase SDK files.</li>
            <li>In Edge/Chrome press F12 → Console and inspect the first red error.</li>
            <li>Correct the missing file/network issue, then reload.</li>
          </ol>
          <div class="prepm-startup-error-actions">
            <button type="button" onclick="location.reload()">Reload PrepMDCAT</button>
            <a class="secondary" href="/">Main website</a>
            <a class="secondary" href="/sign-in/">Open login</a>
          </div>
          <small>Startup was stopped safely rather than leaving an endless loading screen.</small>
        </section>
      </main>`;
    var detailNode = document.getElementById("prepm-boot-error-detail");
    if (detailNode) detailNode.textContent = detail;
  }

  window.addEventListener("error", function (event) {
    if (event && event.target && event.target.tagName === "SCRIPT" && event.target.src) {
      window.__PREPMDCAT_LAST_SCRIPT_ERROR = "Could not load: " + event.target.src;
    }
  }, true);

  window.addEventListener("unhandledrejection", function (event) {
    window.__PREPMDCAT_LAST_ASYNC_ERROR = event && event.reason ? (event.reason.stack || event.reason.message || String(event.reason)) : "Unknown rejected promise";
  });


  // Installable PrepMDCAT app + offline app shell.
  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    window.__PREPMDCAT_INSTALL_PROMPT = event;
    document.dispatchEvent(new Event("prepm-install-ready"));
  });
  window.addEventListener("appinstalled", function () {
    window.__PREPMDCAT_INSTALL_PROMPT = null;
  });
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(function (error) {
        console.warn("PrepMDCAT offline app shell could not register:", error);
      });
    }, { once: true });
  }

  import("./main.js")
    .then(function () {
      bootFinished = true;
      window.__PREPMDCAT_MODULE_LOADED = true;
    })
    .catch(showError);

  window.setTimeout(function () {
    if (bootFinished) return;
    var root = appRoot();
    if (root && root.querySelector(".loading-screen")) {
      showError(window.__PREPMDCAT_LAST_SCRIPT_ERROR || window.__PREPMDCAT_LAST_ASYNC_ERROR || "The app module did not finish loading within 14 seconds. Check the first red error in the browser Console and verify the js/main.js and src helper files exist.");
    }
  }, 14000);
})();
