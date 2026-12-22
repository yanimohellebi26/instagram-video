# SubSense — interface

Interface React + Vite de SubSense. Elle envoie un fichier à `POST /analyser-fichier` ou un lien à `POST /analyser`, lit le flux NDJSON renvoyé par le backend et affiche l'avancement de chaque étape, la transcription et l'analyse.

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tests Vitest de src/pipeline.js
npm run lint
npm run build
```

L'adresse de l'API se règle avec `VITE_API_URL` dans le `.env` à la racine du dépôt (par défaut `http://localhost:8000`). Voir le [README principal](../README.md).
