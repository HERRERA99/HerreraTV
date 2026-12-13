# LIB-02 · Live channel directory

Implemented in 0.1.0. [Player decision](../adr/0002-libmpv-playback.md)

## Interaction

Choose En directo, select a group or all channels and type to search. Tab moves between
the input, categories and channels. Each list has a single tab stop. Arrows, Page Up,
Page Down, Home and End move the cursor. Enter or Space selects the visible option.
During playback the channel drawer uses the same filtered ordering and highlights the
current channel. The player retains its own left/right channel controls.

## Data and failure handling

The first browse request returns the match count, categories and up to 80 entries.
Only visible options and a four-row margin are mounted. Each subsequent batch is loaded
on demand and cached near the viewport. Switching search or category invalidates stale
requests. Failed requests can be retried without discarding the persistent catalog.

## Checks

- [x] UI test with 500 groups and 50,000 channels. Jump to the last item, play it, then switch to its predecessor.
- [x] SQLite test of ordering and search on 50,000 items.
- [x] Windows manual test with the loopback Xtream fixture. Open a live channel, switch
  with the right arrow, pause and verify the drawer selection.
- [x] Exercise the same provider's movie, track menu and next episode control.
