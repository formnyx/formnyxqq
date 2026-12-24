const front = document.querySelector("#sample");
const back = document.querySelector("#receipt");
function switchCard(showInbox) {
  front.hidden = showInbox;
  back.hidden = !showInbox;
  document.querySelector(".demo").classList.toggle("sent", showInbox);
  document.querySelector("#demo-view").textContent = showInbox
    ? "Inbox"
    : "Preview";
  document.querySelector("#demo-count").textContent = showInbox
    ? "1 sample response"
    : "Ready to collect";
  const heading = (showInbox ? back : front).querySelector("h2");
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
}
document
  .querySelector("#try")
  .addEventListener("click", () => switchCard(true));
document
  .querySelector("#again")
  .addEventListener("click", () => switchCard(false));
document.querySelector("#copy").addEventListener("click", async () => {
  const url = document.querySelector(".github").href;
  const status = document.querySelector("#copied");
  try {
    await navigator.clipboard.writeText(url);
    status.textContent = "Project link copied";
  } catch {
    status.textContent = url;
  }
});

if (
  !matchMedia("(prefers-reduced-motion: reduce)").matches &&
  "IntersectionObserver" in window
) {
  const section = document.querySelector(".statement");
  const heading = section.querySelector("h2");
  let index = 0;
  for (const line of [...heading.childNodes]) {
    if (line.nodeType !== Node.TEXT_NODE) continue;
    line.replaceWith(
      ...line.textContent.split(/(\s+)/).map((word) => {
        if (!word.trim()) return word;
        const part = document.createElement("span");
        part.style.setProperty("--i", String(index++));
        part.textContent = word;
        return part;
      }),
    );
  }
  section.classList.add("waiting");
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) {
        section.classList.remove("waiting");
        observer.disconnect();
      }
    },
    { threshold: 0.22 },
  );
  observer.observe(section);
}
