# Bass practice player

Eight songs, each as the full mix, bass and drums, or bass only, with the 5-string bass tab or the rhythm guitar chords following along. Add `#guitar` to the address to open the guitar view.

Open `index.html` in a browser. It needs no install and no internet connection.

- `audio/full`, `audio/drums`, `audio/bass`: the recordings
- `tabs/` and `chords/`: the bass tabs and guitar chords as text. After editing one, run `python3 build-tabs.py` and raise the `?v=` numbers in `index.html`
- `app.js`: the player. The song list and the start time of bar 1 are at the top

Keys: space plays and pauses, left and right move one bar, up and down change speed, 1, 2 and 3 pick the version, B and G pick bass or guitar, L loops.
