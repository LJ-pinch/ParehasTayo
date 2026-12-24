# Parehas Tayo: context mula sa chat sa claude.ai

Mag-reply sa Taglish. Si Lara ang may-ari: host siya ng Christmas game ng pamilya niya (mga kapatid, baka pati si Mama). Medyo KJ ang mga kasali, kaya dapat simple, mabilis, at malinaw kung sino ang panalo.

## Ano ang laro
- "Parehas Tayo": may tanong na "Sino…?", at pipili ng pangalan ang bawat isa sa sariling phone.
- May isang **judge**, gaya ni Mama. Sumasali siya sa phone pero hindi siya kasali sa pera. **Ang sagot niya ang tamang sagot**, kaya walang naka-set na sagot.
- +₱10 sa bawat player na pareho ang sagot sa judge. 10 tanong, pataasan ng score, at ang final score ang mismong perang matatanggap. Max ₱100 bawat player.
- Daloy ng bawat tanong: lalabas sa TV ang tanong → babasahin ng host nang malakas → pipindutin ng host ang "Simulan ang 5 seconds" → sasagot ang lahat, kasama ang judge.
- Pag na-lock o naubos ang oras, wala nang palitan. Pag walang sagot ang judge, walang may pera, at pwedeng "Ulitin ito".
- Laptop ang host screen, naka-AirPlay sa TV. Hindi lumalabas sa TV ang mga boto hangga't hindi tapos ang round.
- Pwede ring "Ano" na tanong: sa question editor, ilagay ang choices pagkatapos ng `|` (hal. `Ano ang pinakamasarap na handa? | Lechon, Spaghetti, Leche flan`). Kung walang `|`, mga pangalan ang choices.
- May "Trial round muna" sa lobby: isang pang-practice na tanong ("Sino ang pinakamatagal maligo?") para sa totoong players, walang pera. Pagkatapos, "Simulan ang totoong laro" sa parehong room. (Pinalitan nito ang lumang bot practice mode.)
- Default questions: ang final 10 ni Lara (nasa `QUESTIONS` sa api/game.js).
- Pinipili ang judge sa lobby: i-tap ang pangalan niya. Pwede ring dagdagan ng "extras", mga pangalang pwedeng iboto kahit hindi naglalaro.

## Paano ginawa
- Static na `public/index.html` (host at player screens) + isang Vercel function na `api/game.js`.
- Naka-save sa Upstash Redis ang state, gamit ang REST API (`KV_REST_API_URL`/`KV_REST_API_TOKEN`). Walang npm dependencies.
- Bawat room ay isang Redis hash: `parehas:<CODE>`, at nabubura pagkalipas ng 12 oras.
- Host secret ang nasa localStorage ng host; player id at key naman sa player.
- Polling ang updates: 0.9s habang bumoboto, 1.5s kung hindi.
- Na-test na nang local (1 TV + 3 phones) gamit ang fake Redis. Hindi pa naide-deploy sa Vercel.

## Susunod na gagawin
- I-deploy sa Vercel, i-connect ang Upstash Redis, at mag-redeploy (tingnan ang README.md).
- Subukan sa laptop at 2 phones bago ang Pasko.

## Iba pang larong napag-usapan (nasa listahan ni Lara)
- "Kailan 'To?": hulaan ang taon ng lumang family picture.
- Stop at 10, Sinong Nagsabi? (family GC), Sinong Umamin?, Bawal Sabihin.
- May hiwalay na "Barya Quiz Pasko" board (artifact sa claude.ai).
