---
'@bitakit/marketplace': patch
'@bitakit/ui': patch
---

Item pages: a picture of the preview row or the README opens at the size of the screen
(`PictureViewer`, on the shared `Dialog`'s new `size="full"`), with the other pictures an arrow
away; READMEs render GitHub's Markdown additions such as tables; `ItemDetail` takes `report`, a
control at the end of the Information section, and `related`, a last section with up to ten
cards of items like this one in a row that scrolls sideways, and "See all". Once the head has
scrolled away, a bar of frosted glass stays at the top with the way back, the item's name and its
main button. Closing the picture viewer returns focus to the picture that opened it.
