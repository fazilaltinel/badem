# Architecture references

Use these streets to judge proportions, colour and silhouette at map height and from the pavement.
The references inform original procedural artwork. No source photographs or lettering are bundled.

## Ankara

- **Tunalı Hilmi**. Compare the horizontal balcony runs at the Üniversite apartments in
  [Sivil Mimari Bellek Ankara](https://studylibtr.com/doc/745754/untitled---sivil-mimari-bellek-ankara).
  Look for deep slabs, long shaded bands and broad living room windows above shop displays.
- **Kızılay**. The [Soysal İşhanı study](https://pdf.journalagent.com/jas/pdfs/JAS_7_1_75_103.pdf#page=19)
  informs the horizontal bands of glazing, narrow vertical dividers and contrasting spandrels.
- **Çankaya**. See Gülden Sokak in [Ayrancım, issue 38](https://ayrancim.org.tr/wp-content/uploads/2026/03/AYRANCIM38.pdf#page=7).
  Compare the repeated apartment floors and the quieter ground floors on residential streets.
- **Ulus**. Compare the stone openings of İş Bankası with the stronger horizontal lines of
  Sümerbank in the [Ankara municipal survey](https://s.ankara.bel.tr/files/4613/4484/5959/ATKD_04.pdf#page=130).
  Both influences should remain visible around the square.

## İstanbul

- **Galata**. Use the [Serdar-ı Ekrem survey](https://dergipark.org.tr/en/download/article-file/624647#page=9)
  for vertically proportioned openings, masonry surrounds and projecting bays in warm plaster.
- **İstiklal**. Compare the projecting upper floors and arches in the
  [Halep Han study](https://research.isikun.edu.tr/bitstreams/8cd58dd0-c2f8-401e-a3e2-43dda28e5d03/download#page=60)
  and [Başak Apartmanı](https://smartbeyoglu.com/rehber/basak-apartmani-26120.html).
  Check that shop glazing sits below the projections and that their sides clear the arches.
- **Sultanahmet**. Compare the [Soğukçeşme study](https://iconarp.ktun.edu.tr/index.php/iconarp/article/download/291/197/1551#page=10)
  and [street photograph](https://mail.web1.ka.gov.tr/media/131521/unutma-%C4%B0stanbul.pdf#page=169).
  Look for pitched roofs, timber cladding on wooden buildings and bays over narrow streets.

## Scope and checks

Mapped streets, signs and place coordinates select a local palette and set of building styles in
50 m cells. These are approximate areas. Building seeds keep the choices stable between detail levels
and workers. Variations in curtains, displays, doors and roof equipment are illustrative. They make
no claim about the current tenant, interior or exact appearance of an individual address.

The area rules apply to ordinary apartments and commercial buildings. Landmark models and mapped
roof shapes retain priority. Other areas still receive the shared window, entrance, shop and roof
improvements. Display rows from the map reserve their own ground floors. Projections use street
clearance, and rooftop equipment needs a base clear of roof edges and courtyard openings.

Run `node --import tsx/esm --test tests/architecture.test.ts` to check the geometry and print
triangle counts for one sample tile per area. Watch for cut windows, partial shop displays, hovering
equipment, and sudden changes in window spacing when moving from map view down to the street.
Use a physical phone to assess shader cost, frame times, loading and memory.
