/**
 * Site-wide Disclaimers, rendered by app/layout.tsx at the bottom of every page.
 * Wording supplied by the site owner — change it only with their sign-off.
 * Item 1 promises that affiliate links are marked "(paid link)": the vendor
 * rows, deals strip and supplier cards add that label to every affiliate link.
 */
const DISCLAIMERS: { title: string; body: string }[] = [
  {
    title: "We earn commissions.",
    body: 'Discounts Peptides earns a commission on purchases made through the affiliate links and codes on this site, at no extra cost to you. Links that pay us are marked "(paid link)".',
  },
  {
    title: "Research use only.",
    body: "Products listed are sold by third-party vendors for laboratory research use only. They are not for human or animal use. This site is for adults 18 and over.",
  },
  {
    title: "We don't sell products.",
    body: "Discounts Peptides does not make, sell, ship or test any product. Each vendor is responsible for its own products, claims, certificates, shipping, refunds and customer service.",
  },
  {
    title: "Prices and codes change.",
    body: "Prices, codes and offers come from vendors and can change, expire or be wrong. Check the vendor's own site before you buy.",
  },
  {
    title: "A listing is not an endorsement.",
    body: "Being listed or linked here does not mean we recommend or vouch for a vendor or product.",
  },
  {
    title: "Other websites.",
    body: "Links take you to third-party websites with their own terms and privacy policies, which we don't control.",
  },
  {
    title: "Use at your own risk.",
    body: "You use this site and any vendor's products at your own risk. To the extent the law allows, Discounts Peptides is not liable for any loss arising from your use of this site or from any vendor's products or services.",
  },
];

export default function SiteDisclaimers() {
  return (
    <section
      id="site-disclaimers"
      className="dp-disclaimers"
      aria-labelledby="dp-disclaimers-title"
    >
      <div className="dp-disclaimers-inner">
        <h2 id="dp-disclaimers-title">Disclaimers</h2>
        <ol className="dp-disclaimers-list">
          {DISCLAIMERS.map((d) => (
            <li key={d.title}>
              <strong>{d.title}</strong> {d.body}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
