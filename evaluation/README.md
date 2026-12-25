# Évaluation de la transcription

## Version en ligne (Silero, Gemini 3.5 Flash, calage)

Mesure du 25 décembre 2026 sur toutes les phrases distinctes du corpus de test FLEURS. `frontend/scripts/evaluer.mjs` appelle le même code que la fonction en ligne, sans indiquer la langue.

| | Phrases | Mots | Taux d'erreur de mots [95 %] | Phrases jamais lues avant la mesure |
|---|---|---|---|---|
| Français | 332 | 8 980 | 3,9 % [3,3 ; 4,5] | 3,9 % [3,0 ; 4,8] sur 132 |
| Anglais | 350 | 7 917 | 3,8 % [3,2 ; 4,4] | 3,9 % [3,0 ; 4,9] sur 150 |

Aucune phrase n'a été rendue vide et la langue a toujours été reconnue. Les réponses brutes sont dans [`resultats/en-ligne/`](resultats/en-ligne/).

Une première passe sur 200 phrases par langue donnait 7,8 % en français et 3,9 % en anglais. En lisant les pires réponses, on a trouvé un défaut du code : quand l'enregistrement commence par un silence, Gemini date la première phrase à 0 s, et le filtre de parole la jetait. Juste avant, un essai de 6 phrases avait montré qu'une voix sous -40 dB était prise pour du silence. Les deux sont corrigés. La dernière colonne ne compte que les phrases qui n'ont pas servi à trouver ces défauts.

```bash
node frontend/scripts/evaluer.mjs --langue fr    # clé Vertex AI dans le .env, 332 appels
node frontend/scripts/evaluer.mjs --langue en    # 350 appels
```

Les réponses d'un modèle hébergé peuvent changer : une nouvelle mesure ne donnera pas exactement les mêmes chiffres.

## Version à installer (faster-whisper)

**Résultats pas encore publiés.** Il n'y a donc aucun chiffre à citer pour cette version.

`evaluer_transcription.py` fait passer chaque extrait par le code de l'application (FFmpeg, filtre de parole, faster-whisper), avec et sans filtre, et mesure :

| Mesure | Extraits | Conditions |
|---|---|---|
| Taux d'erreur de mots | 200 phrases distinctes de FLEURS (test) en français, 200 en anglais | son propre ; musique ajoutée à 5 dB sous la parole |
| Extraits parlés rendus vides | les mêmes | ce que coûte le filtre |
| Texte inventé | 200 passages de 12 s de musique sans voix, 200 de bruit, 200 de souffle très faible | langue détectée automatiquement |

Le modèle de l'application (`small`) est comparé à `large-v3`. Les intervalles à 95 % viennent d'un bootstrap sur les extraits (taux d'erreur) ou de la formule de Wilson (proportions).

### Lancer

```bash
# Essai de quelques minutes sur processeur, musique et bruit de synthèse
python evaluation/evaluer_transcription.py -n 2 --modeles tiny --sortie /tmp/essai

# Mesure complète (GPU ; MUSAN : 11 Go à télécharger)
wget https://www.openslr.org/resources/17/musan.tar.gz && tar xzf musan.tar.gz
python evaluation/evaluer_transcription.py -n 200 --modeles small large-v3 \
  --materiel cuda --calcul int8 --musan musan
```

Le rapport et les versions utilisées sont écrits dans `evaluation/resultats/`.

## Limites connues d'avance

- FLEURS est un corpus de phrases lues, au calme : un vrai reel (parole spontanée, plusieurs voix, effets sonores) sera plus difficile.
- Les intervalles viennent d'un bootstrap sur les phrases. Les deux textes comparés sont seulement mis en minuscules et débarrassés de leur ponctuation : « 3 » et « trois » comptent comme une erreur.
- Pour la version en ligne, ni la musique de fond ni les sons sans parole n'ont été mesurés à cette échelle : seuls quelques extraits sont vérifiés par les tests.
- FLEURS est public : on ne peut pas exclure que Gemini l'ait vu à l'entraînement.
- Certains bruits de MUSAN contiennent une foule indistincte.
- Les seuils du filtre ont été réglés sur 18 extraits, dont 8 passages d'une seule musique de synthèse. La mesure complète dira s'ils tiennent sur de la vraie musique.

Corpus : [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0) et [MUSAN](https://www.openslr.org/17/) (CC BY 4.0), téléchargés et non redistribués ici.
