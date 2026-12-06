import { EMAIL_FROM, escapeHtml } from "./subscriber-email.mjs";

export function renderNewsletterEmail({
  subscriber,
  subject,
  paragraphs,
  links,
  radar = [],
  unsubscribe,
}) {
  const htmlLinks = (items) =>
    items
      .map(
        ([label, url]) =>
          `<a href="${escapeHtml(url)}" style="color:#005a9e">${escapeHtml(label)}</a>`,
      )
      .join(" · ");
  const textLinks = (items) =>
    items.map(([label, url]) => `${label}: ${url}`).join("\n");
  const heading = "Awesome Intune Newsletter";
  const footer =
    "UgurLabs UG (haftungsbeschränkt), Fährstraße 217, 40221 Düsseldorf, Germany";
  const unsubscribeLabel = "Unsubscribe from these emails";

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f8fafc;color:#142136;font:16px/1.6 Arial,sans-serif">
  <main style="max-width:600px;margin:auto;padding:32px 20px">
    <p style="color:#005a9e;font-weight:bold">${heading}</p>
    <h1 style="font-size:26px;line-height:1.25">${escapeHtml(subject)}</h1>
    ${paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("")}
    ${
      radar.length
        ? `<h2 style="font-size:20px">On the radar</h2>
    <ul>${radar.map(({ title, why, source_label, url }) => `<li style="margin-bottom:16px"><strong>${escapeHtml(title)}</strong><br>${escapeHtml(why)}<br>${htmlLinks([[source_label, url]])}</li>`).join("")}</ul>`
        : ""
    }
    <p>${htmlLinks(links)}</p>
    <hr style="border:0;border-top:1px solid #d4dce6">
    <p style="font-size:13px">${htmlLinks([[unsubscribeLabel, unsubscribe.unsubscribeUrl]])}<br>${escapeHtml(footer)}</p>
  </main>
</body>
</html>`;

  const text = [
    heading,
    subject,
    ...paragraphs,
    ...(radar.length
      ? [
          "On the radar",
          ...radar.map(
            ({ title, why, source_label, url }) =>
              `${title}\n${why}\n${source_label}: ${url}`,
          ),
        ]
      : []),
    textLinks(links),
    `${unsubscribeLabel}: ${unsubscribe.unsubscribeUrl}\n${footer}`,
  ].join("\n\n");

  return {
    from: EMAIL_FROM,
    to: subscriber.email,
    subject,
    html,
    text,
    headers: unsubscribe.headers,
  };
}
