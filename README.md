# Parehas Tayo

Party game: pipili ang bawat player ng pangalan sa sariling phone, at may pera ang magkakapareho. Ang TV o laptop ang host screen.

## I-deploy sa Vercel

1. Ilagay ang folder na ito sa isang GitHub repo, tapos sa Vercel: **Add New → Project → Import**. Framework preset: **Other**. Walang build command. (O kaya, sa loob ng folder: `npx vercel --prod`.)
2. Sa project, buksan ang **Storage**, gumawa ng **Upstash Redis** (free plan), at i-connect sa project na ito. Ito ang maglalagay ng `KV_REST_API_URL` at `KV_REST_API_TOKEN`. Gumagana rin ang `UPSTASH_REDIS_REST_URL` at `UPSTASH_REDIS_REST_TOKEN`.
3. **Mag-redeploy**, kasi sa bagong deployment lang papasok ang mga variable.
4. Gamitin ang production link (`...vercel.app`), hindi ang preview link, kasi maaaring humingi ng Vercel login ang preview.

## Maglaro

1. Sa laptop/TV: buksan ang link → **Gumawa ng room**.
2. Sa phone: i-scan ang QR → ilagay ang pangalan → **Sumali**.
3. Sa laptop/TV: i-tap ang pangalan ng **judge** (hal. Mama), ayusin ang oras, pera, at tanong → **Simulan**.
4. Sa bawat tanong: basahin nang malakas → **Simulan ang 5 seconds**. Panalo ang pareho ng sagot sa judge.

## Trial round

Sa lobby, i-tap ang **Trial round muna (walang pera)** para masubukan ng lahat ang isang tanong. Pagkatapos, **Simulan ang totoong laro**. Hindi na kailangang sumali ulit.

## Mga file

- `api/game.js`: server. Dito ang default na tanong (`QUESTIONS`) at ang scoring (`reveal`).
- `public/index.html`: lahat ng screen.
- `public/qrcode.js`: QR code library ni Kazuhiko Arase (MIT).

Walang dependencies. Nabubura ang room pagkalipas ng 12 oras.
