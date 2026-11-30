async function countViewerBytes() {
  const expected = await (await fetch("./viewer-bytes.json")).json();
  const response = await fetch("./viewer.js");
  if (!response.ok || !response.body)
    throw Error("The viewer download failed.");
  let received = 0;
  for await (const chunk of response.body) received += chunk.byteLength;
  return received === expected;
}

window.viewerStreamReady = countViewerBytes();
