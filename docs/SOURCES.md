# Sources

Every species in `src/species.json` lists its sources. This file is generated from that table by
`npm run species`; the short values each page gave are kept in `docs/research/source-facts.json` (retrieved
2026-12-29).

## How the numbers were made

- **Native status, duration, growth habit:** USDA NRCS PLANTS Database (public domain).
- **USDA hardiness zones, height, bloom season, flower color:** North Carolina Extension Gardener Plant Toolbox
  (NC State University). Zones are stored as whole zones `[min, max]` (e.g. "3a ... 8b" becomes `[3, 8]`).
- **Bloom months:** Lady Bird Johnson Wildflower Center Native Plant Database (native species only). Its months
  cover the whole range (Texas blooms earlier), so the day-of-year windows in `pheno` are **estimates** narrowed
  to northern Virginia (Front Royal, zone 7a, 200 m), the same reference place as AvioWeave Trees.
- **Invasive rank:** Virginia DCR Invasive Plant Species List, effective September 2024 (Japanese honeysuckle:
  High; bull thistle: Medium). Non-native species not on that list (Queen Anne's lace, chicory, dandelion, white
  clover, broadleaf plantain) are marked `native: false, invasive: false`.
- **Wind:** Beaufort force bands in knots from the NWS Miami "Beaufort Wind Scale" table
  (https://www.weather.gov/mfl/beaufort), converted to m/s in `src/wind.js`.
- **Climate shift:** Hopkins' bioclimatic law (4 days per degree of latitude and per 122 m / 400 ft of elevation
  for spring events; 2.5 days for fall, the same ratio Trees uses). The zone shift (one half zone taken as about
  2 degrees of latitude in the eastern US, so 8 spring days) is an **estimate**. USDA zones: each half zone is a
  5 F band of the average annual extreme minimum temperature (https://planthardiness.ars.usda.gov/).
- **Estimates:** each species' `estimates` array names the fields that are estimates rather than read off a
  source: always `pheno` (see above), plus `zones` where the Toolbox gave none (bloodroot, dandelion, common
  ragweed) and `height_m` where it gave none or the source range was unclear. Colors, leaf and flower shapes,
  seed head types and winter forms are drawn from the same pages' descriptions and from common field knowledge;
  treat them as artistic approximations.

## References

| id | reference | license / use |
| --- | --- | --- |
| `usda` | USDA NRCS PLANTS Database: plant profile (native status, duration, growth habit) | US government work, public domain |
| `ncsu` | North Carolina Extension Gardener Plant Toolbox, NC State University (USDA hardiness zones, height, bloom season, flower/leaf traits) | facts cited, page text not copied |
| `lbj` | Lady Bird Johnson Wildflower Center Native Plant Database, University of Texas at Austin (bloom months across the range, size notes) | facts cited, page text not copied |
| `va_dcr` | Virginia DCR Natural Heritage, Virginia Invasive Plant Species List (effective September 2024) (https://www.dcr.virginia.gov/natural-heritage/document/nh-invasive-plant-list-2024.pdf) | Commonwealth of Virginia publication, facts cited |

## Per species

| # | species | zones | bloom (Front Royal, est.) | sources | estimates |
| --- | --- | --- | --- | --- | --- |
| 1 | Black-eyed Susan (*Rudbeckia hirta*) | 3a-8b | Jun 9 - Sep 7 | [usda](https://plants.usda.gov/plant-profile/RUHI2) [ncsu](https://plants.ces.ncsu.edu/plants/rudbeckia-hirta/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=RUHI2) | pheno |
| 2 | Purple coneflower (*Echinacea purpurea*) | 3a-8b | Jun 19 - Aug 28 | [usda](https://plants.usda.gov/plant-profile/ECPU) [ncsu](https://plants.ces.ncsu.edu/plants/echinacea-purpurea/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=ECPU) | pheno |
| 3 | Queen Anne's lace (*Daucus carota*), non-native | 4a-11b | Jun 14 - Sep 17 | [usda](https://plants.usda.gov/plant-profile/DACA6) [ncsu](https://plants.ces.ncsu.edu/plants/daucus-carota/) | height_m, pheno |
| 4 | Chicory (*Cichorium intybus*), non-native | 3a-8b | Jun 9 - Sep 27 | [usda](https://plants.usda.gov/plant-profile/CIIN) [ncsu](https://plants.ces.ncsu.edu/plants/cichorium-intybus/) | pheno |
| 5 | Common milkweed (*Asclepias syriaca*) | 3a-9b | Jun 14 - Jul 19 | [usda](https://plants.usda.gov/plant-profile/ASSY) [ncsu](https://plants.ces.ncsu.edu/plants/asclepias-syriaca/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=ASSY) | pheno |
| 6 | Butterfly weed (*Asclepias tuberosa*) | 3a-9b | Jun 9 - Aug 3 | [usda](https://plants.usda.gov/plant-profile/ASTU) [ncsu](https://plants.ces.ncsu.edu/plants/asclepias-tuberosa/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=ASTU) | pheno |
| 7 | Canada goldenrod (*Solidago canadensis*) | 5a-9b | Aug 28 - Oct 17 | [usda](https://plants.usda.gov/plant-profile/SOCA6) [ncsu](https://plants.ces.ncsu.edu/plants/solidago-canadensis/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=SOCA6) | pheno |
| 8 | New England aster (*Symphyotrichum novae-angliae*) | 4a-8b | Sep 7 - Oct 22 | [usda](https://plants.usda.gov/plant-profile/SYNO2) [ncsu](https://plants.ces.ncsu.edu/plants/symphyotrichum-novae-angliae/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=SYNO2) | pheno |
| 9 | Hollow Joe-Pye weed (*Eutrochium fistulosum*) | 4a-8b | Jul 19 - Sep 12 | [usda](https://plants.usda.gov/plant-profile/EUFI14) [ncsu](https://plants.ces.ncsu.edu/plants/eutrochium-fistulosum/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=EUFI14) | pheno |
| 10 | New York ironweed (*Vernonia noveboracensis*) | 5a-9b | Aug 3 - Sep 17 | [usda](https://plants.usda.gov/plant-profile/VENO) [ncsu](https://plants.ces.ncsu.edu/plants/vernonia-noveboracensis/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=VENO) | pheno |
| 11 | Wild bergamot (*Monarda fistulosa*) | 3a-9b | Jun 24 - Aug 8 | [usda](https://plants.usda.gov/plant-profile/MOFI) [ncsu](https://plants.ces.ncsu.edu/plants/monarda-fistulosa/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=MOFI) | pheno |
| 12 | Cardinal flower (*Lobelia cardinalis*) | 3a-9b | Jul 24 - Sep 22 | [usda](https://plants.usda.gov/plant-profile/LOCA2) [ncsu](https://plants.ces.ncsu.edu/plants/lobelia-cardinalis/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=LOCA2) | height_m, pheno |
| 13 | Jewelweed (spotted touch-me-not) (*Impatiens capensis*) | 2a-11b | Jul 14 - Oct 7 | [usda](https://plants.usda.gov/plant-profile/IMCA) [ncsu](https://plants.ces.ncsu.edu/plants/impatiens-capensis/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=IMCA) | pheno |
| 14 | American pokeweed (*Phytolacca americana*) | 4a-8b | Jun 19 - Sep 27 | [usda](https://plants.usda.gov/plant-profile/PHAM4) [ncsu](https://plants.ces.ncsu.edu/plants/phytolacca-americana/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=PHAM4) | pheno |
| 15 | Common ragweed (*Ambrosia artemisiifolia*) | 3a-10b | Aug 8 - Sep 22 | [usda](https://plants.usda.gov/plant-profile/AMAR2) [ncsu](https://plants.ces.ncsu.edu/plants/ambrosia-artemisiifolia/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=AMAR2) | zones, pheno |
| 16 | Bull thistle (*Cirsium vulgare*), non-native, **invasive (VA medium)** | 3a-8b | Jul 9 - Sep 12 | [usda](https://plants.usda.gov/plant-profile/CIVU) [ncsu](https://plants.ces.ncsu.edu/plants/cirsium-vulgare/) [va_dcr](https://www.dcr.virginia.gov/natural-heritage/document/nh-invasive-plant-list-2024.pdf) | pheno |
| 17 | Virginia bluebells (*Mertensia virginica*) | 3a-9b | Apr 5 - May 5 | [usda](https://plants.usda.gov/plant-profile/MEVI3) [ncsu](https://plants.ces.ncsu.edu/plants/mertensia-virginica/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=MEVI3) | pheno, site |
| 18 | Large-flowered trillium (*Trillium grandiflorum*) | 4a-8b | Apr 15 - May 10 | [usda](https://plants.usda.gov/plant-profile/TRGR4) [ncsu](https://plants.ces.ncsu.edu/plants/trillium-grandiflorum/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=TRGR4) | height_m, pheno |
| 19 | Mayapple (*Podophyllum peltatum*) | 3a-8b | Apr 22 - May 15 | [usda](https://plants.usda.gov/plant-profile/POPE) [ncsu](https://plants.ces.ncsu.edu/plants/podophyllum-peltatum/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=POPE) | pheno, site |
| 20 | Bloodroot (*Sanguinaria canadensis*) | 3a-8b | Mar 13 - Apr 5 | [usda](https://plants.usda.gov/plant-profile/SACA13) [ncsu](https://plants.ces.ncsu.edu/plants/sanguinaria-canadensis/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=SACA13) | zones, height_m, pheno |
| 21 | Common blue violet (*Viola sororia*) | 3a-7b | Mar 31 - May 10 | [usda](https://plants.usda.gov/plant-profile/VISO) [ncsu](https://plants.ces.ncsu.edu/plants/viola-sororia/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=VISO) | pheno |
| 22 | Christmas fern (*Polystichum acrostichoides*) | 3a-9b | - | [usda](https://plants.usda.gov/plant-profile/POAC4) [ncsu](https://plants.ces.ncsu.edu/plants/polystichum-acrostichoides/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=POAC4) | pheno, site |
| 23 | Cinnamon fern (*Osmundastrum cinnamomeum*) | 4a-9b | Apr 20 - Jun 9 | [usda](https://plants.usda.gov/plant-profile/OSCI) [ncsu](https://plants.ces.ncsu.edu/plants/osmundastrum-cinnamomeum/) | pheno, site |
| 24 | Hay-scented fern (*Dennstaedtia punctilobula*) | 3a-8b | - | [usda](https://plants.usda.gov/plant-profile/DEPU2) [ncsu](https://plants.ces.ncsu.edu/plants/dennstaedtia-punctilobula/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=DEPU2) | pheno |
| 25 | Dandelion (*Taraxacum officinale*), non-native | 3a-10b | Mar 21 - May 25 | [usda](https://plants.usda.gov/plant-profile/TAOF) [ncsu](https://plants.ces.ncsu.edu/plants/taraxacum-officinale/) | zones, pheno |
| 26 | White clover (*Trifolium repens*), non-native | 3a-10b | May 5 - Sep 17 | [usda](https://plants.usda.gov/plant-profile/TRRE3) [ncsu](https://plants.ces.ncsu.edu/plants/trifolium-repens/) | pheno |
| 27 | Broadleaf plantain (*Plantago major*), non-native | 3a-12b | Jun 9 - Sep 17 | [usda](https://plants.usda.gov/plant-profile/PLMA2) [ncsu](https://plants.ces.ncsu.edu/plants/plantago-major/) | height_m, pheno |
| 28 | Wild onion (*Allium canadense*) | 4a-8b | May 15 - Jun 14 | [usda](https://plants.usda.gov/plant-profile/ALCA3) [ncsu](https://plants.ces.ncsu.edu/plants/allium-canadense/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=ALCA3) | pheno |
| 29 | Broadleaf cattail (*Typha latifolia*) | 3a-10b | Jun 4 - Jul 4 | [usda](https://plants.usda.gov/plant-profile/TYLA) [ncsu](https://plants.ces.ncsu.edu/plants/typha-latifolia/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=TYLA) | pheno, site |
| 30 | Soft rush (*Juncus effusus*) | 4a-9b | Jun 14 - Jul 29 | [usda](https://plants.usda.gov/plant-profile/JUEF) [ncsu](https://plants.ces.ncsu.edu/plants/juncus-effusus/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=JUEF) | pheno, site |
| 31 | Little bluestem (*Schizachyrium scoparium*) | 3a-9b | Aug 3 - Sep 17 | [usda](https://plants.usda.gov/plant-profile/SCSC) [ncsu](https://plants.ces.ncsu.edu/plants/schizachyrium-scoparium/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=SCSC) | pheno, site |
| 32 | Switchgrass (*Panicum virgatum*) | 5a-9b | Jul 19 - Sep 7 | [usda](https://plants.usda.gov/plant-profile/PAVI2) [ncsu](https://plants.ces.ncsu.edu/plants/panicum-virgatum/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=PAVI2) | pheno |
| 33 | Broomsedge (*Andropogon virginicus*) | 3a-9b | Sep 2 - Oct 12 | [usda](https://plants.usda.gov/plant-profile/ANVI2) [ncsu](https://plants.ces.ncsu.edu/plants/andropogon-virginicus/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=ANVI2) | pheno, site |
| 34 | Virginia creeper (*Parthenocissus quinquefolia*) | 3a-10b | May 30 - Jun 24 | [usda](https://plants.usda.gov/plant-profile/PAQU2) [ncsu](https://plants.ces.ncsu.edu/plants/parthenocissus-quinquefolia/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=PAQU2) | pheno |
| 35 | Poison ivy (*Toxicodendron radicans*) | 4a-10b | May 10 - Jun 9 | [usda](https://plants.usda.gov/plant-profile/TORA2) [ncsu](https://plants.ces.ncsu.edu/plants/toxicodendron-radicans/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=TORA2) | pheno |
| 36 | Trumpet creeper (*Campsis radicans*) | 4a-10b | Jun 24 - Sep 2 | [usda](https://plants.usda.gov/plant-profile/CARA2) [ncsu](https://plants.ces.ncsu.edu/plants/campsis-radicans/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=CARA2) | pheno |
| 37 | Japanese honeysuckle (*Lonicera japonica*), non-native, **invasive (VA high)** | 5a-8b | May 5 - Jun 24 | [usda](https://plants.usda.gov/plant-profile/LOJA) [ncsu](https://plants.ces.ncsu.edu/plants/lonicera-japonica/) [va_dcr](https://www.dcr.virginia.gov/natural-heritage/document/nh-invasive-plant-list-2024.pdf) | pheno |
| 38 | Firewheel (blanket flower) (*Gaillardia pulchella*) | 5a-9b | May 30 - Sep 17 | [usda](https://plants.usda.gov/plant-profile/GAPU) [ncsu](https://plants.ces.ncsu.edu/plants/gaillardia-pulchella/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=GAPU) | pheno, site |
| 39 | Lanceleaf coreopsis (*Coreopsis lanceolata*) | 4a-9b | May 15 - Jun 24 | [usda](https://plants.usda.gov/plant-profile/COLA5) [ncsu](https://plants.ces.ncsu.edu/plants/coreopsis-lanceolata/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=COLA5) | pheno |
| 40 | Sea oats (*Uniola paniculata*) | 7a-11b | Jun 19 - Jul 19 | [usda](https://plants.usda.gov/plant-profile/UNPA) [ncsu](https://plants.ces.ncsu.edu/plants/uniola-paniculata/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=UNPA) | pheno, site |
| 41 | Pink muhly grass (*Muhlenbergia capillaris*) | 5a-9b | Sep 27 - Nov 1 | [usda](https://plants.usda.gov/plant-profile/MUCA2) [ncsu](https://plants.ces.ncsu.edu/plants/muhlenbergia-capillaris/) [lbj](https://www.wildflower.org/plants/result.php?id_plant=MUCA2) | pheno |

## What each source said

| species | USDA PLANTS | NC State Toolbox (zones; height; bloom) | Wildflower Center (bloom months; size) |
| --- | --- | --- | --- |
| Black-eyed Susan | Rudbeckia hirta L.: native (L48), Annual/Biennial/Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 2 ft. 0 in. - 4 ft. 0 in.; Spring / Summer | Jun, Jul, Aug, Sep, Oct; Up to about 3 feet tall. |
| Purple coneflower | Echinacea purpurea (L.) Moench: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 3 ft. 0 in. - 4 ft. 0 in.; Summer | Apr, May, Jun, Jul, Aug, Sep; Up to about 4 feet tall. |
| Queen Anne's lace | Daucus carota L.: introduced (L48), Biennial | 4a, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 10a, 10b, 11a, 11b; -; Fall / Summer | - |
| Chicory | Cichorium intybus L.: introduced (L48), Biennial/Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 3 ft. 0 in. - 4 ft. 0 in.; Fall / Summer | - |
| Common milkweed | Asclepias syriaca L.: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 3 ft. 0 in. - 5 ft. 0 in.; Summer | Jun, Jul, Aug; Typically 3-5 feet (90-150 cm) but can reach 8 feet (240 cm) in ditches and gardens. |
| Butterfly weed | Asclepias tuberosa L.: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 1 ft. 0 in. - 2 ft. 0 in.; Spring / Summer | May, Jun, Jul, Aug, Sep; 1-2 ft (30-60 cm). |
| Canada goldenrod | Solidago canadensis L.: native (L48), Perennial | 5a, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 2 ft. 0 in. - 6 ft. 0 in.; Fall / Summer | Sep, Oct, Nov; Up to about 6 feet tall. |
| New England aster | Symphyotrichum novae-angliae (L.) G.L. Nesom: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 3 ft. 0 in. - 6 ft. 0 in.; Fall / Summer | Aug, Sep, Oct; Up to about 6 feet tall. |
| Hollow Joe-Pye weed | Eutrochium fistulosum (Barratt) E.E. Lamont: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 4 ft. 0 in. - 8 ft. 0 in.; Fall / Summer | Jul, Aug, Sep; Normally 5 to 7 feet high, but can reach 12 feet. |
| New York ironweed | Vernonia noveboracensis (L.) Michx.: native (L48), Perennial | 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 5 ft. 0 in. - 8 ft. 0 in.; Fall / Summer | Aug, Sep; Up to about 7 feet tall. |
| Wild bergamot | Monarda fistulosa L.: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 2 ft. 0 in. - 4 ft. 0 in.; Fall / Summer | May, Jun, Jul, Aug, Sep; Up to about 5 feet tall. |
| Cardinal flower | Lobelia cardinalis L.: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 4 ft. 0 in. - 5 ft. 0 in.; Fall / Summer | May, Jun, Jul, Aug, Sep, Oct; Up to about 6 feet tall. |
| Jewelweed (spotted touch-me-not) | Impatiens capensis Meerb.: native (L48), Annual | 2a, 2b, 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b, 10a, 10b, 11a, 11b; 2 ft. 0 in. - 5 ft. 0 in.; Fall / Summer | Jul, Aug, Sep, Oct; Up to about 5 feet tall. |
| American pokeweed | Phytolacca americana L.: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 4 ft. 0 in. - 10 ft. 0 in.; Fall / Summer | Jan, Feb, Mar, Apr, May, Jun, Jul, Aug, Sep, Oct, Nov, Dec; Up to about 20 feet tall, often much shorter. |
| Common ragweed | Ambrosia artemisiifolia L.: introduced + native (L48), Annual | -; 1 ft. 0 in. - 6 ft. 0 in.; Fall / Summer | Jun, Jul, Aug; Up to about 5 feet tall, often much shorter. |
| Bull thistle | Cirsium vulgare (Savi) Ten.: introduced (L48), Biennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; -; Summer | - |
| Virginia bluebells | Mertensia virginica (L.) Pers. ex Link: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 1 ft. 6 in. - 2 ft. 0 in.; Spring | Mar, Apr, May, Jun; Up to about 2 feet tall. |
| Large-flowered trillium | Trillium grandiflorum (Michx.) Salisb.: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 1 ft. 0 in. - 3 ft. 0 in.; Spring | May, Jun; Up to about 15 inches tall. |
| Mayapple | Podophyllum peltatum L.: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 1 ft. 0 in. - 1 ft. 6 in.; Spring | Mar, Apr, May; Height: 12-18 inches |
| Bloodroot | Sanguinaria canadensis L.: native (L48), Perennial | -; -; Spring | Mar, Apr; Up to about 2 feet tall. |
| Common blue violet | Viola sororia Willd.: native (L48), Annual/Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b; 0 ft. 6 in. - 0 ft. 10 in.; Spring / Summer | Mar, Apr, May; Up to about 10 inches tall. |
| Christmas fern | Polystichum acrostichoides (Michx.) Schott: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 1 ft. 0 in. - 3 ft. 0 in.; - | -; Normally 1.5 to 2 feet, occasionally 3 feet tall. |
| Cinnamon fern | Osmunda cinnamomea L.: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 2 ft. 0 in. - 6 ft. 0 in.; - | - |
| Hay-scented fern | Dennstaedtia punctilobula (Michx.) T. Moore: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 1 ft. 0 in. - 2 ft. 0 in.; - | -; Up to about 4 feet tall. |
| Dandelion | Taraxacum officinale F.H. Wigg.: introduced + native (L48), Perennial | -; 0 ft. 2 in. - 0 ft. 6 in.; Spring | - |
| White clover | Trifolium repens L.: introduced (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b, 10a, 10b; 0 ft. 4 in. - 0 ft. 6 in.; Spring / Summer | - |
| Broadleaf plantain | Plantago major L.: introduced (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b, 10a, 10b, 11a, 11b, 12a, 12b; -; Spring / Summer | - |
| Wild onion | Allium canadense L.: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 0 ft. 8 in. - 1 ft. 6 in.; Spring / Summer | May, Jun, Jul; Flower stalk up to about 12 inches tall. |
| Broadleaf cattail | Typha latifolia L.: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b, 10a, 10b; 5 ft. 0 in. - 10 ft. 0 in.; Spring / Summer | Apr, May, Jun; Growing in dense, grassy mats, cattails reach a usual height of 7 feet, but may be up to about 10 feet. Stems are tall, erect and unbranched. |
| Soft rush | Juncus effusus L.: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 1 ft. 0 in. - 3 ft. 0 in.; Summer | Jul, Aug, Sep; Up to about 4 feet tall. |
| Little bluestem | Schizachyrium scoparium (Michx.) Nash: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 2 ft. 0 in. - 4 ft. 0 in.; Fall / Summer | Jun, Jul, Aug, Sep, Oct, Nov, Dec; Up to about 7 feet tall, often shorter. |
| Switchgrass | Panicum virgatum L.: native (L48), Perennial | 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 3 ft. 0 in. - 7 ft. 0 in.; Fall / Summer / Winter | Aug, Sep, Oct, Nov; Up to about 10 feet tall, often shorter. |
| Broomsedge | Andropogon virginicus L.: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 2 ft. 0 in. - 4 ft. 0 in.; Fall | Sep, Oct, Nov; Up to about 6 feet tall, sometimes taller. |
| Virginia creeper | Parthenocissus quinquefolia (L.) Planch.: native (L48), Perennial | 3a, 3b, 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b, 10a, 10b; 30 ft. 0 in. - 50 ft. 0 in.; Spring / Summer | May, Jun; Stems climbing or scrambling, up to about 40 feet long. |
| Poison ivy | Toxicodendron radicans (L.) Kuntze: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b, 10a, 10b; 1 ft. 0 in. - 150 ft. 0 in.; Spring | Apr, May, Jun; Up to about 18 inches tall on forest floor. Up to about 5 feet tall when shrub-like. Up to about 100 feet long as a vine. |
| Trumpet creeper | Campsis radicans (L.) Seem. ex Bureau: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b, 10a, 10b; 30 ft. 0 in. - 40 ft. 0 in.; Summer | Jun, Jul, Aug, Sep; Stems up to about 35 feet long. |
| Japanese honeysuckle | Lonicera japonica Thunb.: introduced (L48), Perennial | 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b; 16 ft. 0 in. - 29 ft. 6 in.; Fall / Spring / Summer | - |
| Firewheel (blanket flower) | Gaillardia pulchella Foug.: native (L48), Annual/Biennial/Perennial | 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 1 ft. 0 in. - 2 ft. 0 in.; Fall / Spring / Summer | May, Jun, Jul, Aug; Up to about 2 feet tall, often shorter. |
| Lanceleaf coreopsis | Coreopsis lanceolata L.: native (L48), Perennial | 4a, 4b, 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 1 ft. 0 in. - 3 ft. 0 in.; Spring / Summer | Apr, May, Jun; Up to about 2 feet tall. |
| Sea oats | Uniola paniculata L.: native (L48), Perennial | 7a, 7b, 8a, 8b, 9a, 9b, 10a, 10b, 11a, 11b; 4 ft. 0 in. - 6 ft. 0 in.; Summer | Jun, Jul; Up to about 8 feet tall. |
| Pink muhly grass | Muhlenbergia capillaris (Lam.) Trin.: native (L48), Perennial | 5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b; 2 ft. 0 in. - 3 ft. 0 in.; Fall | Oct; Up to about 5 feet tall, often shorter. |
