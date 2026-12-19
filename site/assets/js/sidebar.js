// Lets the sidebar be folded away on wide screens, leaving a thin strip with the
// button to bring it back. The choice is remembered between pages (localStorage key
// "sidebar"); head-end.html applies it before the page is drawn, so it doesn't flash.
// On narrow screens the sidebar is Hextra's menu, and none of this applies.
(() => {
  const sidebar = document.querySelector(".hextra-sidebar-container");
  if (!sidebar) return;
  const root = document.documentElement;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "sidebar-toggle";
  button.innerHTML = '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M12.5 5 7.5 10l5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const show = () => {
    const collapsed = root.classList.contains("sidebar-collapsed");
    button.setAttribute("aria-expanded", String(!collapsed));
    button.setAttribute("aria-label", collapsed ? "Show sidebar" : "Hide sidebar");
    button.title = collapsed ? "Show sidebar" : "Hide sidebar";
  };
  button.addEventListener("click", () => {
    const collapsed = root.classList.toggle("sidebar-collapsed");
    try { localStorage.setItem("sidebar", collapsed ? "collapsed" : "open"); } catch {}
    show();
  });
  show();
  sidebar.prepend(button);
})();
