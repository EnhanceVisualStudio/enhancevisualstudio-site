import { Zip, ZipPassThrough } from "./vendor.mjs";
export function archives(photos, ticket, box) {
  const parts = [];
  let total = 0;
  for (const p of photos) {
    if (!parts.length || total + p.bytes > 64000000) {
      parts.push([]);
      total = 0;
    }
    parts.at(-1).push(p);
    total += p.bytes;
  }
  box.replaceChildren();
  const text = document.createElement("p");
  text.textContent =
    parts.length +
    " ZIP file(s) · Download each part separately to keep memory usage low.";
  box.append(text);
  let busy = false;
  parts.forEach((part, i) => {
    const button = document.createElement("button"),
      label = "Save ZIP " + (i + 1) + " · " + part.length + " photos";
    button.textContent = label;
    box.append(button);
    button.onclick = async () => {
      if (busy) return;
      busy = true;
      const chunks = [];
      try {
        const zip = new Zip((err, data) => {
          if (err) throw err;
          chunks.push(data);
        });
        for (const [j, p] of part.entries()) {
          button.textContent = "Preparing " + (j + 1) + " / " + part.length;
          const r = await fetch(await ticket(p));
          if (!r.ok) throw Error();
          const file = new ZipPassThrough(
            j + 1 + "-" + p.name.replace(/[^a-z0-9_.-]/gi, "_"),
          );
          zip.add(file);
          const reader = r.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            file.push(value);
          }
          file.push(new Uint8Array(), true);
        }
        zip.end();
        const x = document.createElement("a");
        x.href = URL.createObjectURL(
          new Blob(chunks, { type: "application/zip" }),
        );
        x.download = "EVS-" + (i + 1) + ".zip";
        x.click();
        setTimeout(() => URL.revokeObjectURL(x.href), 15000);
        button.textContent = "✓ " + label;
      } catch {
        button.textContent = "Retry · " + label;
        text.textContent =
          "Could not download. Check your connection and gallery permissions.";
      } finally {
        busy = false;
      }
    };
  });
}
