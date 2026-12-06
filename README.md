# BalmBench

BalmBench is a bench-side app for natural lip balm and body lotion: formulas and version history, safety guardrails, batch making, inventory, costing, and lot traceability.

Live app: [https://bcariveau.github.io/BalmBench/](https://bcariveau.github.io/BalmBench/)

It is a static Vite + React + TypeScript app. Data stays in this browser until you connect a private GitHub Gist. You can install it on Android Chrome and keep working offline.

Recipes scale by container count (using that container's fill weight) or by total batch weight. The bench stores every weight in grams. The app shows US units by default: imperial (oz, lb, fl oz) and °F. Settings → Units switches to metric (g, kg, mL) and Settings → Temperature to °C; the batch workshop has quick toggles for both. Recipes are stored in grams and °C, and temperatures and weights written in recipe steps are shown in the chosen units, so switching is exact. Each raw material keeps purchase options (supplier, pack size, and price) plus a shelf life and a minimum stock. The bundled supplier catalog in `src/data/pack-sizes.json` is merged on first run and when the supplier catalog is empty, and Settings or Inventory can load it again after a preview. Inventory → Raw shows usable stock (expired lots are listed but never used by batches), what is low or expiring, and every pack size from every supplier, ranked by unit price. Receive stock lets you pick the exact pack and supplier that arrived and how many. Reorder works with no planned batches (it tops everything up to minimum stock), shows each supplier's best option per material, then plans the batches you intend to make, then picks the pack mix with the lowest cost per usable gram and groups it by supplier. A null flat rate is unknown shipping (unless you enter an estimate); a handling fee is added on every order to that supplier. Containers list every pack (count and price) from every supplier too. When the bundled supplier catalog has sizes or prices your bench lacks, Inventory and Reorder offer to add them; packs you entered after the catalog's check date are kept. Reorder includes containers for planned batches and minimum stock, and each material can be switched to the sizes you prefer: "Only this size" buys just enough of that pack and scales with the plan, while a typed quantity stays fixed. Each received lot records what was actually paid. Costing prices a few batch sizes side by side from the lots that would be used first, and prices a shortage from the cheapest purchase option. Recipes → Recipe library offers eight more starting recipes (three lip balms, a whipped body butter, a lotion bar and three lotions), each built only from catalog ingredients, with sources linked and step-by-step instructions. Adding one also adds any ingredient or container it needs. Recipes and steps are illustrated in the brand palette; regenerate the art with `node scripts/make-recipe-art.mjs`. Print labels builds lip-tube, tin, and jar labels on common Avery sheets, or a custom sheet you measure. Text is sized in real print units and fitted to each label (ingredients never below 6 pt), and an alignment test prints just the outlines. Enter a container's way-around, side height, or lid diameter under Inventory → Catalog and the label dialog marks each sheet as fitting or not. A v1 or v2 backup or private Gist still loads; it is migrated to this schema on the way in.

## Local development

```bash
npm ci
npm run dev
```

Other checks:

```bash
npm test
npx tsc --noEmit
npm run build
npm run preview
```

The dev server uses `/`. Production and `vite preview` use `/BalmBench/`, which is the GitHub Pages path.

## GitHub Pages

Pushes to `main` run `.github/workflows/deploy.yml`. In the repository settings, set Pages → Build and deployment → Source to **GitHub Actions**.

## Cloud sync

Settings → Cloud sync uses a **classic** GitHub personal access token with the `gist` scope. Fine-grained tokens cannot access Gists.

1. Open GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic).
2. Generate a new classic token and enable only the `gist` scope.
3. Paste it into BalmBench. It stays in this browser and is sent only to `https://api.github.com`.

On connect, BalmBench looks through your Gists for a private one named BalmBench or containing `balmbench-data.json`. If none exists, it creates one. A second device only needs the same token. If both sides changed, the app asks you to keep local, keep cloud, or download a backup instead of overwriting either copy.

Export JSON, import JSON, and Reset to starter seed are in the same settings panel. The starter catalog was verified on 2026-11-23.
