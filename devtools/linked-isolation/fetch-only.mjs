async function checksumViewerDownload() {
  const response = await fetch("./viewer.js");
  if (!response.ok) throw Error("The viewer module download failed.");
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    await response.arrayBuffer(),
  );
  return Array.from(new Uint8Array(bytes), (value) =>
    value.toString(16).padStart(2, "0"),
  ).join("");
}

window.viewerFetchReady = checksumViewerDownload();
