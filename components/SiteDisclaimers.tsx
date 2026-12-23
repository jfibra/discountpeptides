import { getDisclaimers } from "@/lib/cms/site-data";

/**
 * Site-wide Disclaimers, rendered by app/(site)/layout.tsx at the bottom of
 * every page. Wording supplied by the site owner — change it only with their
 * sign-off. Edited in the admin (Site copy → disclaimers); the built-in text is
 * in lib/cms/defaults.ts. Item 1 promises that affiliate links are marked
 * "(paid link)": the vendor rows, deals strip and supplier cards add that label
 * to every affiliate link.
 */
export default async function SiteDisclaimers() {
  const disclaimers = await getDisclaimers();
  return (
    <section
      id="site-disclaimers"
      className="dp-disclaimers"
      aria-labelledby="dp-disclaimers-title"
    >
      <div className="dp-disclaimers-inner">
        <h2 id="dp-disclaimers-title">Disclaimers</h2>
        <ol className="dp-disclaimers-list">
          {disclaimers.map((d, i) => (
            <li key={i}>
              <strong>{d.title}</strong> {d.body}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
