import "server-only";
import sanitizeHtml from "sanitize-html";

/**
 * Cleans HTML typed into the admin's copy blocks before it is stored. Allows
 * the markup the site's templates use (headings, paragraphs, lists, links,
 * spans/divs with classes) and nothing executable: no scripts, event
 * handlers, iframes, forms or javascript: links.
 */
export function sanitizeCopyHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: [
      "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "small", "code", "blockquote",
      "a", "span", "div", "section", "aside", "h1", "h2", "h3", "h4", "ul", "ol", "li",
    ],
    allowedAttributes: {
      "*": ["class", "id", "style", "aria-label", "aria-labelledby", "aria-hidden", "title"],
      a: ["href", "target", "rel", "class", "id", "title"],
    },
    allowedStyles: { "*": { "--reveal-delay": [/^\d{1,4}ms$/] } },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attribs) => {
        if (attribs.target === "_blank") attribs.rel = "noopener noreferrer";
        return { tagName, attribs };
      },
    },
  });
}

/** Plain text (strips every tag). */
export function plainText(s: string): string {
  return sanitizeHtml(s, { allowedTags: [], allowedAttributes: {} }).trim();
}
