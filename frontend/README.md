# SubSense — interface

Interface React + Vite de SubSense et fonction Vercel de la version en ligne (`api/analyser.js`). En mode `demo`, la page appelle cette fonction ; sinon, elle s'adresse au backend installé (`POST /analyser-fichier` et `POST /analyser`).

```bash
npm install
npm run dev      # http://localhost:5173
npm run dev:demo # version en ligne et sa fonction, avec la clé du .env à la racine
npm test         # tests Vitest (interface, calage, fonction)
npm run lint
npm run build
```

L'adresse de l'API se règle avec `VITE_API_URL` dans le `.env` à la racine du dépôt (par défaut `http://localhost:8000`). Voir le [README principal](../README.md).
