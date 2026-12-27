# Winner Finder · Morocco

A private product research workspace for Morocco. Compare store listings, log Moroccan ad sightings, test a delivered price and check profit after courier payouts and refunds. Discovery is aimed at adult women. Sales validation is specific to the offer, destination, channel and audience you choose.

## Run locally

Use Node.js 24 and npm. On Windows, extract the full folder before opening **Start-Winner-Finder.cmd**. It installs the dependencies if missing and starts the app at http://localhost:3147. The first database initialization may take a few seconds.

For other systems or development, run the following and open http://localhost:3000.

```sh
npm ci
npm run dev
```

No external database or paid API is needed locally. The database lives in `.data/db`. Stop the server before backing up or copying that directory. Never run two processes against the same directory. Existing product records and notes survive upgrades. Legacy winner labels without settlement evidence move back to Testing. The first upgrade recomputes discovery scores and clears the old global autocomplete cache from product scores.

The Git repository contains source and a dated starter catalog. The private desktop archive also contains the supplied database. Keep personal data, passwords and the local database out of Git.

## First visit

- **Discover** sorts Moroccan listings first. Filter by price, store, score, recent observation, movement, photos and product type. Try `بوني`, `brosse` or `bague`. A bookmark shortlists a product. The product title opens the original review panel and notes.
- **Test in Morocco** opens a separate MAD study on any card. Before using it, enter the actual delivered price, landed cost, packing, failed-delivery fees, reserve, handling and cost per distinct order request. Set the two conversion rates independently. The three tabs after Economics track comparison evidence, supply and settled orders.
- **Market & ads** suggests listings of a similar type from other local shops. Verify the contents, seller, city, home delivery and stock before checking a row. A product page preview can fill a public MAD price. External search links use Moroccan settings where available. Use the same seller name across observations. Log only ads seen in Morocco. Keep the same network and ad ID across sightings.
- **Supply & interest** can read a supported AliCasa wholesale link. It checks the minimum tier against the lot total. Manually confirm the landed cost, sample, seller and fees. Use the supplied Darija scripts only when they match your offer.
- **Save study** stores a single working study per product. Changes made in an open study remain local until saved. A revision conflict prevents overwriting a newer study. Export before changing an experiment or clearing batches. Exports are JSON records, not automatic backups.
- **Morocco Lab** highlights up to three qualified decisions. If none qualify, it shows the gaps. **Ad watch** groups recent observations by seller, supports network and age filters and links to the original ad. No direct Meta or TikTok feed is connected. Counts reflect your reviewed observations. A month between sightings does not establish continuous activity or sales.

## Evidence and economics

The catalog score ranks research leads. Unknown tests receive no points. A store's collection position, a Google autocomplete suggestion and a favorable acquisition estimate cannot mark an item as a winner. Store rankings can be curated. The main catalog uses a USD accounting base for international products and keeps MAD listing prices separately. If exchange rates are unavailable the app reuses previous rates or an illustrative 10 MAD per USD. Morocco Lab operates directly in DH.

Let `r` be shipped requests divided by valid requests and `d` be paid deliveries divided by shipments. For a successful-delivery tariff, contribution per valid request equals

```text
r × [ d × (delivered price − landed goods − delivery − reserve)
      − packing − (1 − d) × failed parcel cost ] − handling − advertising
```

Include any nonrefundable outbound fees or lost inventory in failed parcel cost. Returned resalable items remain stock. The downside scenario subtracts ten percentage points from each rate, floored at zero, and increases advertising cost by 20%. Figures exclude fixed overhead and taxes. A positive base case alone is insufficient.

Pilot rules require two independent local comparisons, complete costs, fresh quotes, verified supply, at least ten price-aware conversations, 30% opting in and a nonnegative downside at paid volume. A validated route additionally requires two distinct, non-overlapping settled batches with 30 or more shipments each, at least 5 DH per request in each and positive combined contribution after setup. The server recalculates these checks from entered totals. It cannot verify a self-reported invoice. These are operating thresholds, not industry averages or a guarantee. Only 2026 observation dates qualify in this edition. After 2026 the app keeps the forecast and records but holds recommendations pending a new market review.

## Sources and freshness

The 27 December 2026 starter snapshot contains 82 observed listings from [Odes](https://odes.ma/collections/meilleures-ventes), [Anulus](https://www.anulus.ma/collections/meilleures-ventes) and [Beauty Market](https://beautymarket.ma/collections/bestsellers). A separate curl-kit scenario is an example offer. It has no verified sales. The dates refer to when listings were observed. The products themselves may have launched earlier. Product photos load from merchant URLs and may change or disappear. No merchant image files are bundled with the source.

The rate reference covers 26 destinations using [Moovia](https://www.moovia.ma/guides/tarifs-livraison-depuis-casablanca/) from Casablanca and [Livo](https://livo.ma/tarif) where matched. Carrier tariffs are dated reference values. Recheck pickup, fees for refusal, delivery and payout terms. Supplier and comparison links are stored in `lib/morocco-2026.json`. Quotes and comparisons older than seven days do not qualify. The app cannot negotiate, buy stock or spend on ads.

## Operations and hosting

**Scan stores** checks eligible Shopify collections, starting with Moroccan shops, then requests selected details. The scanner limits repeat visits, checks robots rules and respects rate-limit responses. Collection parsing depends on the public markup. Observe merchant terms and image rights. Use the product form, browser bookmark or CSV import if a shop does not permit automatic access. CSV fields are `title,price,cost,currency,url,image,type`. Plain price and cost columns default to MAD. The legacy product export includes USD columns.

```sh
npm test
npm run build
npm start -- --hostname 127.0.0.1
```

For Vercel, import the private repo and connect Neon Postgres. Set `DATABASE_URL`, `APP_PASSWORD` and `CRON_SECRET` as private environment variables, then deploy. Never commit actual values. The daily job at 06:00 UTC checks stores within its time budget. Local use only scans on demand. A fresh hosted database starts from the public catalog. The private desktop database is not uploaded. [Vercel Hobby](https://vercel.com/docs/plans/hobby) is restricted to personal, non-commercial use. Use a suitable commercial plan if operating a business. Check current hosting and database terms before deployment.
