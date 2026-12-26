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

Mesure du 24 décembre 2026 : 200 phrases de FLEURS par langue, calcul en int8 sur un GPU L40S, faster-whisper 1.2.1. `small` est le modèle utilisé par défaut. Entre crochets, l'intervalle à 95 %.

**Texte inventé quand personne ne parle** (part des extraits où du texte sort)

| Modèle | Extraits | Sans filtre | Avec le filtre de SubSense |
|---|---|---|---|
| `small` | 200 musiques | 46 % [39 ; 53] | 1 % [0,3 ; 3,6] |
| `small` | 200 bruits | 32 % [26 ; 39] | 1 % [0,3 ; 3,6] |
| `small` | 200 souffles très faibles | 10 % [7 ; 15] | 0 % [0 ; 1,9] |
| `large-v3` | 200 musiques | 95 % [91 ; 97] | 2 % [0,8 ; 5,0] |
| `large-v3` | 200 bruits | 80,5 % [75 ; 85] | 1,5 % [0,5 ; 4,3] |
| `large-v3` | 200 souffles très faibles | 99,5 % [97 ; 100] | 0 % [0 ; 1,9] |

**Taux d'erreur de mots, avec le filtre**

| Modèle | Français, au calme | Français, musique à 5 dB | Anglais, au calme | Anglais, musique à 5 dB |
|---|---|---|---|---|
| `small` | 12,6 % [11,2 ; 14,0] | 25,3 % [22,4 ; 28,1] | 7,1 % [6,0 ; 8,3] | 9,3 % [8,0 ; 10,6] |
| `large-v3` | 5,3 % [4,4 ; 6,1] | 9,2 % [7,9 ; 10,8] | 4,7 % [3,9 ; 5,6] | 5,7 % [4,8 ; 6,6] |

Aucun des 800 extraits parlés (400 phrases, avec et sans musique) n'a été rendu vide par le filtre, avec l'un ou l'autre modèle. Sans filtre, les taux d'erreur sont les mêmes à moins de 0,7 point près. En français, `small` se trompe donc sur un mot sur huit au calme et un sur quatre avec de la musique ; `large-v3` fait nettement mieux mais demande une machine plus puissante (`WHISPER_LOCAL_MODEL=large-v3`).

Tous les chiffres, avec des exemples de texte inventé, sont dans [`resultats/version-installee/`](resultats/version-installee/).

### Méthode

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

Le rapport et les versions utilisées sont écrits dans `evaluation/resultats/`. L'application, elle, tourne sur processeur : même modèle et même calcul en int8, mais ce cas n'a pas été mesuré à part.

## Limites

- FLEURS est un corpus de phrases lues, au calme : un vrai reel (parole spontanée, plusieurs voix, effets sonores) sera plus difficile.
- Les intervalles viennent d'un bootstrap sur les phrases. Les deux textes comparés sont seulement mis en minuscules et débarrassés de leur ponctuation : « 3 » et « trois » comptent comme une erreur.
- Pour la version en ligne, ni la musique de fond ni les sons sans parole n'ont été mesurés à cette échelle : seuls quelques extraits sont vérifiés par les tests.
- FLEURS est public : on ne peut pas exclure que Gemini l'ait vu à l'entraînement.
- Certains bruits de MUSAN contiennent une foule indistincte.
- Les seuils du filtre ont été réglés sur 18 extraits, dont 8 passages d'une seule musique de synthèse. Ils ont tenu sur les 400 extraits de musique et de bruit de MUSAN, à 1 ou 2 % près ; une chanson avec paroles n'a pas été essayée.

Corpus : [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0) et [MUSAN](https://www.openslr.org/17/) (CC BY 4.0), téléchargés et non redistribués ici.
