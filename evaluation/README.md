# Évaluation de la transcription

**État : script prêt, mesure complète pas encore faite.** Il n'y a donc aucun résultat à citer.

`evaluer_transcription.py` fait passer chaque extrait par le code de l'application (FFmpeg, filtre de parole, faster-whisper), avec et sans filtre, et mesure :

| Mesure | Extraits | Conditions |
|---|---|---|
| Taux d'erreur de mots | 200 phrases distinctes de FLEURS (test) en français, 200 en anglais | son propre ; musique ajoutée à 5 dB sous la parole |
| Extraits parlés rendus vides | les mêmes | ce que coûte le filtre |
| Texte inventé | 200 passages de 12 s de musique sans voix, 200 de bruit, 200 de souffle très faible | langue détectée automatiquement |

Le modèle de l'application (`small`) est comparé à `large-v3`. Les intervalles à 95 % viennent d'un bootstrap sur les extraits (taux d'erreur) ou de la formule de Wilson (proportions).

## Lancer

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
- Les deux textes comparés sont seulement mis en minuscules et débarrassés de leur ponctuation : « 3 » et « trois » comptent comme une erreur.
- Certains bruits de MUSAN contiennent une foule indistincte.
- Les seuils du filtre ont été réglés sur 18 extraits, dont 8 passages d'une seule musique de synthèse. La mesure complète dira s'ils tiennent sur de la vraie musique.

Corpus : [FLEURS](https://huggingface.co/datasets/google/fleurs) (CC BY 4.0) et [MUSAN](https://www.openslr.org/17/) (CC BY 4.0), téléchargés et non redistribués ici.
