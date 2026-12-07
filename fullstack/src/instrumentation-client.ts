// Extensions can mark controls in both the initial HTML and later streamed
// fragments. Remove only the transient form marker while the document loads.
const marker = "fdprocessedid";
const markedControl = `:is(input,button,select,textarea)[${marker}]`;

function clearMarker(element: Element) {
  if (element.matches(markedControl)) element.removeAttribute(marker);
}

document.querySelectorAll(markedControl).forEach(clearMarker);
if (document.readyState !== "complete") {
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === "attributes" && record.target instanceof Element) {
        clearMarker(record.target);
      } else {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          clearMarker(node);
          node.querySelectorAll(markedControl).forEach(clearMarker);
        }
      }
    }
  });
  observer.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: [marker],
  });
  window.addEventListener("load", () => observer.disconnect(), { once: true });
}
