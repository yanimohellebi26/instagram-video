# Transcription : résultats mesurés

200 extraits au plus par langue et par type ; musique : MUSAN sans voix à 5.0 dB ; calcul int8 sur cuda ; faster-whisper 1.2.1. Entre crochets, l'intervalle de confiance à 95 %.

## Taux d'erreur de mots

| Modèle | Extraits | Sans filtre | Avec filtre |
|---|---|---|---|
| small | fr/propre (n = 200) | 13.2 % [11.8 ; 14.6] | 12.6 % [11.2 ; 14.0] |
| small | fr/musique (n = 200) | 25.3 % [22.7 ; 28.1] | 25.3 % [22.4 ; 28.1] |
| small | en/propre (n = 200) | 6.9 % [5.9 ; 8.0] | 7.1 % [6.0 ; 8.3] |
| small | en/musique (n = 200) | 9.3 % [7.9 ; 10.7] | 9.3 % [8.0 ; 10.6] |
| large-v3 | fr/propre (n = 200) | 5.5 % [4.6 ; 6.3] | 5.3 % [4.4 ; 6.1] |
| large-v3 | fr/musique (n = 200) | 9.0 % [7.7 ; 10.4] | 9.2 % [7.9 ; 10.8] |
| large-v3 | en/propre (n = 200) | 4.6 % [3.8 ; 5.4] | 4.7 % [3.9 ; 5.6] |
| large-v3 | en/musique (n = 200) | 5.6 % [4.7 ; 6.5] | 5.7 % [4.8 ; 6.6] |

## Extraits parlés rendus vides

| Modèle | Extraits | Sans filtre | Avec filtre |
|---|---|---|---|
| small | fr/propre (n = 200) | 0.0 % [0.0 ; 1.9] | 0.0 % [0.0 ; 1.9] |
| small | fr/musique (n = 200) | 0.0 % [0.0 ; 1.9] | 0.0 % [0.0 ; 1.9] |
| small | en/propre (n = 200) | 0.0 % [0.0 ; 1.9] | 0.0 % [0.0 ; 1.9] |
| small | en/musique (n = 200) | 0.0 % [0.0 ; 1.9] | 0.0 % [0.0 ; 1.9] |
| large-v3 | fr/propre (n = 200) | 0.0 % [0.0 ; 1.9] | 0.0 % [0.0 ; 1.9] |
| large-v3 | fr/musique (n = 200) | 0.0 % [0.0 ; 1.9] | 0.0 % [0.0 ; 1.9] |
| large-v3 | en/propre (n = 200) | 0.0 % [0.0 ; 1.9] | 0.0 % [0.0 ; 1.9] |
| large-v3 | en/musique (n = 200) | 0.0 % [0.0 ; 1.9] | 0.0 % [0.0 ; 1.9] |

## Texte inventé sans parole

| Modèle | Extraits | Sans filtre | Avec filtre |
|---|---|---|---|
| small | musique (n = 200) | 46.0 % [39.2 ; 52.9] | 1.0 % [0.3 ; 3.6] |
| small | bruit (n = 200) | 32.0 % [25.9 ; 38.8] | 1.0 % [0.3 ; 3.6] |
| small | silence (n = 200) | 10.0 % [6.6 ; 14.9] | 0.0 % [0.0 ; 1.9] |
| large-v3 | musique (n = 200) | 95.0 % [91.0 ; 97.3] | 2.0 % [0.8 ; 5.0] |
| large-v3 | bruit (n = 200) | 80.5 % [74.5 ; 85.4] | 1.5 % [0.5 ; 4.3] |
| large-v3 | silence (n = 200) | 99.5 % [97.2 ; 99.9] | 0.0 % [0.0 ; 1.9] |
