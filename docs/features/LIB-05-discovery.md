# LIB-05 · Filters, languages, recommendations and history

Implemented in 0.2.0. Covers LIB-05, LIB-07, LIB-19 and LIB-20.

## Filters and order

Movies and Series offer category, genre, language, year, rating, quality and watched state. Each
list shows only the values in the catalog, with their counts. Titles can follow the order of the
source, date added, rating, release or name. My List, History and Search filter by type.

Provider labels such as `ES: Title (2024) 4K` become a clean name plus language, year and quality.
Genres are unified across languages, so *Sci-Fi* and *Ciencia ficción* are one. The original label
stays in the technical sheet.

## Languages

| Origin | When |
|---|---|
| Tracks of the file | After playing the title, or with **Comprobar idiomas** |
| Provider details | When the title page loads |
| Name or category | Always, as a hint |

The best origin available wins. A title without data shows no flag. **Comprobar idiomas** opens the
file for a moment, which uses a connection of the subscription, so it only runs on request.

## Recommendations

Home and the catalogs show *Recomendado para ti*, *Porque has visto…*, best rated titles and a
selection that changes daily. Scores use genres, people, categories and country of what was watched
or saved, with more weight for recent and finished titles. Ratings, year and the preferred language
break ties. Watched titles, adult content and repeated editions are left out. Everything runs on
the device.

## History

History can be deleted in whole, by type or title by title, always after a confirmation for more
than one. Deleting it also forgets the resume point and affects recommendations. My List does not
change. Movies, episodes and seasons can be marked as watched. Removing a title from Continue
watching keeps its progress and lasts until it is played again.

## Checks

- [x] Unit tests of label parsing and genres.
- [x] Storage tests of filters, facets, order, grouping, recommendations, history and migration
  from earlier schemas.
- [x] Order and search on 50,000 synthetic items.
- [x] UI tests of filters, confirmation before deleting, languages and related titles.
- [x] App with the synthetic provider.
- [ ] Hide and reorder categories.
