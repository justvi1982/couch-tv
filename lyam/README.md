# Lyam's ochtendroutine

The TV reads **ochtend.json** in this folder when Couch TV starts and every 30 minutes. Change it here
on github.com (the pencil at the top right of the file, then **Commit changes**); no new app is needed.

- **start** / **einde**: from what time the cards open by themselves, and until when (24 hour clock).
- **dagen**: the days it starts by itself: `ma`, `di`, `wo`, `do`, `vr`, `za`, `zo`.
- **taken**: the tasks, in order. Each has a **plaatje** (an emoji) and a **taak** (the words on the card).
  Add, remove or move lines; keep the commas between them and the quotes around the words.
- **video** (optional): a YouTube link that opens when Lyam presses OK on that card. One link for every day,
  `"video": "https://www.youtube.com/watch?v=..."`, or one per day as below. A day without a link just ticks
  the task off.

If the file has a mistake, the TV keeps using the last good version.
