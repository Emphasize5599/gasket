# Railroad bridges: heights given to the other half of a divided road

Made 2027-01-02. The rule is `otherHalf()` in `tools/gen-rail-bridges.js`; this is a list of what it did that day, nothing reads it.

The lists give one height for one bridge. Our map has an entry for each half of a divided road, and only the nearest one got the height. Now the other half gets it too, where all of this is true:

- the same road, the same kind of road, the other direction;
- the same piece of railroad above it on the map, and no other railroad;
- at most 60 m away, no farther than the bridge is long, and a bridge of 200 m at most;
- the lists have exactly one row for the first half, and none for the other half or beside it;
- no sign or other list gives the first half a lower height.

**How safe it is.** About 160 bridges have a row on one half and a sign of their own on the other. In none of them would the row have let a 13 ft 6 in truck under a half that is too low while the first half is high enough. The biggest difference was the Dallas North Tollway: 19 ft 1 in in the list, 15 ft 4 in on the sign of the other half.

**206 entries got a height, 203 of them open to a 13 ft 6 in truck.** Texas DOT 61, Minnesota DOT 57, Ohio DOT 35, Illinois DOT 19, National Bridge Inventory 15, Washington State DOT 6, Oklahoma DOT 3, Kansas DOT 3, District of Columbia 3, Indiana DOT 3, Connecticut DOT 1.

Left unknown on purpose: places where the list has several rows (one for each direction or lane), such as all 18 in Colorado, and long viaducts.

| Road | Place | Height | List | To the other half |
|---|---|---|---|---|
| I 395 | 41.90381, -71.89704 | 15 ft 11 in | Connecticut DOT | 27 m |
| US 50 | 38.91726, -76.97959 | 14 ft 3 in | District of Columbia | 14 m |
| Kansas Avenue Northwest | 38.96386, -77.00953 | 14 ft 4 in | District of Columbia | 11 m |
| Piney Branch Road Northwest | 38.97793, -77.01920 | 15 ft 10 in | District of Columbia | 12 m |
| IL 48 | 39.86937, -88.97301 | 14 ft 3 in | Illinois DOT | 16 m |
| US 150 | 40.12423, -87.64552 | 14 ft 0 in | Illinois DOT | 8 m |
| I 57 | 40.13977, -88.29136 | 15 ft 10 in | Illinois DOT | 29 m |
| US 30 | 41.52986, -88.03626 | 14 ft 6 in | Illinois DOT | 11 m |
| East 130th Street | 41.65895, -87.56052 | 15 ft 4 in | Illinois DOT | 31 m |
| IL 43 | 41.69038, -87.79740 | 14 ft 7 in | Illinois DOT | 15 m |
| South South Chicago Avenue | 41.72383, -87.54697 | 14 ft 6 in | Illinois DOT | 6 m |
| East 87th Street | 41.73682, -87.59534 | 14 ft 0 in | Illinois DOT | 8 m |
| IL 50 | 41.83287, -87.74356 | 14 ft 6 in | Illinois DOT | 14 m |
| I 55 | 41.84729, -87.63108 | 18 ft 2 in | Illinois DOT | 16 m |
| Roosevelt Road | 41.86340, -87.87578 | 14 ft 5 in | Illinois DOT | 28 m |
| Des Plaines Avenue | 41.87475, -87.81513 | 14 ft 2 in | Illinois DOT | 10 m |
| IL 64 | 41.90992, -87.72018 | 14 ft 8 in | Illinois DOT | 10 m |
| West Foster Avenue | 41.97536, -87.74302 | 14 ft 4 in | Illinois DOT | 8 m |
| McLean Boulevard | 41.97922, -88.31638 | 19 ft 8 in | Illinois DOT | 14 m |
| US 14 | 41.99014, -87.73181 | 13 ft 8 in | Illinois DOT | 11 m |
| IL 22 | 42.19975, -87.83458 | 14 ft 7 in | Illinois DOT | 13 m |
| US 14 | 42.22582, -88.27890 | 15 ft 4 in | Illinois DOT | 20 m |
| IL 137 | 42.32484, -87.83973 | 13 ft 10 in | Illinois DOT | 15 m |
| US 52 | 40.39477, -86.92112 | 28 ft 3 in | Indiana DOT | 22 m |
| US 52 | 40.39600, -86.92104 | 16 ft 6 in | Indiana DOT | 21 m |
| US 52 | 40.41687, -86.92382 | 19 ft 6 in | Indiana DOT | 23 m |
| I 35 | 37.62510, -97.29609 | 14 ft 8 in | Kansas DOT | 13 m |
| US 169 | 37.66226, -95.47953 | 16 ft 9 in | Kansas DOT | 13 m |
| US 77 | 37.83532, -96.84960 | 15 ft 6 in | Kansas DOT | 17 m |
| US 59 | 43.62782, -95.57989 | 16 ft 5 in | Minnesota DOT | 19 m |
| I 90 Business | 43.66548, -92.96042 | 13 ft 4 in | Minnesota DOT | 9 m |
| I 90 | 43.66973, -94.64341 | 16 ft 2 in | Minnesota DOT | 32 m |
| US 218 | 43.67859, -92.96080 | 15 ft 9 in | Minnesota DOT | 15 m |
| CR 45 | 44.09078, -93.22972 | 16 ft 2 in | Minnesota DOT | 12 m |
| MN 4 | 44.29818, -94.72565 | 14 ft 3 in | Minnesota DOT | 8 m |
| MN 13 | 44.77908, -93.35051 | 14 ft 4 in | Minnesota DOT | 13 m |
| US 169 BUS | 44.79521, -93.54450 | 17 ft 8 in | Minnesota DOT | 18 m |
| US 169 BUS | 44.79572, -93.54382 | 16 ft 2 in | Minnesota DOT | 16 m |
| I 35W | 44.82907, -93.29253 | 14 ft 10 in | Minnesota DOT | 18 m |
| CR 17 | 44.85834, -93.54824 | 17 ft 4 in | Minnesota DOT | 13 m |
| MN 5 | 44.86186, -93.28339 | 14 ft 11 in | Minnesota DOT | 17 m |
| CR 51 | 44.91096, -93.14661 | 16 ft 9 in | Minnesota DOT | 14 m |
| Louisiana Avenue South | 44.93422, -93.36765 | 16 ft 3 in | Minnesota DOT | 14 m |
| CH 37 | 44.94464, -93.08816 | 14 ft 4 in | Minnesota DOT | 14 m |
| I 94 | 44.95183, -93.17627 | 14 ft 5 in | Minnesota DOT | 49 m |
| I 94 | 44.96643, -93.21875 | 17 ft 1 in | Minnesota DOT | 38 m |
| CR 52 | 44.99132, -93.22648 | 15 ft 4 in | Minnesota DOT | 24 m |
| CR 27 | 44.99252, -93.22719 | 14 ft 10 in | Minnesota DOT | 14 m |
| Northeast Johnson Street | 44.99758, -93.23712 | 14 ft 10 in | Minnesota DOT | 10 m |
| MN 65 | 45.00356, -93.24741 | 16 ft 5 in | Minnesota DOT | 11 m |
| MN 36 | 45.00958, -93.09511 | 14 ft 8 in | Minnesota DOT | 22 m |
| US 12 | 45.01036, -93.67888 | 16 ft 8 in | Minnesota DOT | 15 m |
| CH 20 | 45.02799, -93.03844 | 25 ft 4 in | Minnesota DOT | 17 m |
| I 94 | 45.03201, -93.28730 | 16 ft 2 in | Minnesota DOT | 34 m |
| CR 9 | 45.03284, -93.37509 | 15 ft 1 in | Minnesota DOT | 9 m |
| CH 49 | 45.03805, -93.10613 | 16 ft 2 in | Minnesota DOT | 35 m |
| MN 55 | 45.04138, -93.52061 | 16 ft 0 in | Minnesota DOT | 14 m |
| US 10 | 45.04756, -93.11105 | 15 ft 8 in | Minnesota DOT | 29 m |
| I 35W | 45.05033, -93.18881 | 16 ft 3 in | Minnesota DOT | 23 m |
| MN 51 | 45.05284, -93.15695 | 15 ft 11 in | Minnesota DOT | 15 m |
| I 694 | 45.06645, -93.19533 | 16 ft 2 in | Minnesota DOT | 20 m |
| I 694 | 45.06898, -93.27160 | 16 ft 2 in | Minnesota DOT | 22 m |
| I 35W | 45.08519, -93.18662 | 16 ft 3 in | Minnesota DOT | 21 m |
| I 35E | 45.08887, -93.05264 | 16 ft 3 in | Minnesota DOT | 21 m |
| US 71 | 45.12893, -95.00336 | 16 ft 2 in | Minnesota DOT | 28 m |
| I 94 | 45.17167, -93.52668 | 16 ft 6 in | Minnesota DOT | 32 m |
| CR 7 | 45.20590, -93.37811 | 16 ft 4 in | Minnesota DOT | 14 m |
| US 169 | 45.29377, -93.55371 | 15 ft 8 in | Minnesota DOT | 21 m |
| 9th Avenue North | 45.56211, -94.16583 | 15 ft 10 in | Minnesota DOT | 10 m |
| MN 23 | 45.56373, -94.14570 | 14 ft 11 in | Minnesota DOT | 11 m |
| I 94 | 45.63124, -94.59393 | 15 ft 10 in | Minnesota DOT | 15 m |
| 3rd Avenue East | 45.88932, -95.36527 | 16 ft 4 in | Minnesota DOT | 13 m |
| US 59 | 46.28539, -96.11839 | 16 ft 3 in | Minnesota DOT | 38 m |
| Idaho Street | 46.68643, -92.21900 | 14 ft 5 in | Minnesota DOT | 11 m |
| I 94 | 46.84706, -96.74722 | 16 ft 0 in | Minnesota DOT | 28 m |
| I 94 | 46.84714, -96.72257 | 16 ft 3 in | Minnesota DOT | 29 m |
| I 94 Business | 46.86973, -96.74742 | 16 ft 4 in | Minnesota DOT | 23 m |
| US 75 | 46.87469, -96.75358 | 14 ft 2 in | Minnesota DOT | 21 m |
| 1st Avenue North | 46.87696, -96.77285 | 17 ft 1 in | Minnesota DOT | 22 m |
| US 10 | 46.87705, -96.31545 | 16 ft 0 in | Minnesota DOT | 25 m |
| MN 61 | 47.01681, -91.70292 | 15 ft 11 in | Minnesota DOT | 13 m |
| US 169 | 47.25295, -93.47620 | 16 ft 4 in | Minnesota DOT | 46 m |
| US 53 | 47.44254, -92.52124 | 16 ft 4 in | Minnesota DOT | 17 m |
| US 169 | 47.47909, -92.81666 | 16 ft 5 in | Minnesota DOT | 36 m |
| US 53 | 47.56134, -92.54578 | 16 ft 4 in | Minnesota DOT | 20 m |
| US 2 | 47.77911, -96.60570 | 15 ft 10 in | Minnesota DOT | 15 m |
| I 75 | 33.76669, -84.38748 | 15 ft 2 in | National Bridge Inventory | 36 m |
| South Lemon Street | 33.86858, -117.91972 | 16 ft 11 in | National Bridge Inventory | 11 m |
| Atlantic Avenue | 33.91609, -118.18964 | 15 ft 10 in | National Bridge Inventory | 12 m |
| Crenshaw Boulevard | 33.92521, -118.32660 | 15 ft 8 in | National Bridge Inventory | 17 m |
| State Street | 33.92800, -118.21703 | 16 ft 2 in | National Bridge Inventory | 19 m |
| 14th Street | 33.97287, -117.37156 | 14 ft 11 in | National Bridge Inventory | 16 m |
| US 74 | 35.21852, -80.81912 | 16 ft 6 in | National Bridge Inventory | 31 m |
| West Sunset Road | 36.07182, -115.20143 | 18 ft 0 in | National Bridge Inventory | 15 m |
| Old U.S. Route 99W | 37.94109, -121.27377 | 15 ft 1 in | National Bridge Inventory | 6 m |
| NJ 36 | 40.41652, -74.07020 | 19 ft 8 in | National Bridge Inventory | 12 m |
| I 190 | 42.93185, -78.90131 | 14 ft 5 in | National Bridge Inventory | 8 m |
| I 405 | 45.52035, -122.68616 | 25 ft 3 in | National Bridge Inventory | 16 m |
| I 405 | 45.52100, -122.68586 | 22 ft 8 in | National Bridge Inventory | 16 m |
| North Interstate Avenue | 45.53301, -122.67208 | 19 ft 8 in | National Bridge Inventory | 18 m |
| US 30 | 45.53508, -122.66678 | 16 ft 2 in | National Bridge Inventory | 14 m |
| US 52 | 38.73980, -82.99016 | 14 ft 9 in | Ohio DOT | 13 m |
| SR 32 | 39.04796, -83.02229 | 17 ft 10 in | Ohio DOT | 30 m |
| SR 32 | 39.04845, -83.01518 | 18 ft 10 in | Ohio DOT | 27 m |
| I 71 | 39.11377, -84.50039 | 14 ft 7 in | Ohio DOT | 52 m |
| US 35 | 39.74745, -84.20874 | 14 ft 9 in | Ohio DOT | 16 m |
| US 35 | 39.74762, -84.20721 | 14 ft 9 in | Ohio DOT | 12 m |
| I 70 | 39.86634, -84.17348 | 17 ft 4 in | Ohio DOT | 22 m |
| I 70 | 39.90338, -83.71640 | 15 ft 11 in | Ohio DOT | 40 m |
| I 270 | 39.93629, -83.12313 | 15 ft 11 in | Ohio DOT | 43 m |
| SR 315 | 39.96187, -83.01928 | 15 ft 3 in | Ohio DOT | 15 m |
| I 270 | 39.98710, -82.85693 | 16 ft 5 in | Ohio DOT | 33 m |
| SR 7 | 40.01257, -80.74218 | 21 ft 5 in | Ohio DOT | 10 m |
| US 36 | 40.28844, -83.01595 | 15 ft 2 in | Ohio DOT | 23 m |
| SR 7 | 40.31335, -80.61572 | 15 ft 4 in | Ohio DOT | 16 m |
| I 77 | 40.63280, -81.45753 | 15 ft 11 in | Ohio DOT | 35 m |
| SR 21 | 40.79135, -81.52451 | 14 ft 5 in | Ohio DOT | 17 m |
| I 76 | 40.96361, -80.65077 | 14 ft 11 in | Ohio DOT | 36 m |
| US 42 | 41.04214, -82.04376 | 15 ft 3 in | Ohio DOT | 20 m |
| I 71 | 41.11624, -81.80857 | 16 ft 3 in | Ohio DOT | 40 m |
| I 80 | 41.25496, -81.46325 | 14 ft 9 in | Ohio DOT | 33 m |
| US 250 | 41.32796, -82.62073 | 15 ft 5 in | Ohio DOT | 11 m |
| I 80 | 41.34248, -81.84459 | 14 ft 10 in | Ohio DOT | 25 m |
| I 80 | 41.35722, -81.90010 | 14 ft 10 in | Ohio DOT | 36 m |
| I 480 | 41.42109, -81.68364 | 16 ft 3 in | Ohio DOT | 49 m |
| I 77 | 41.43439, -81.64906 | 15 ft 10 in | Ohio DOT | 15 m |
| I 71 | 41.44572, -81.76318 | 14 ft 8 in | Ohio DOT | 31 m |
| I 490 | 41.47980, -81.65859 | 14 ft 9 in | Ohio DOT | 20 m |
| US 20 | 41.50439, -81.65155 | 14 ft 5 in | Ohio DOT | 17 m |
| I 90 | 41.51601, -81.67475 | 14 ft 11 in | Ohio DOT | 15 m |
| I 280 | 41.64178, -83.49658 | 17 ft 9 in | Ohio DOT | 31 m |
| SR 2 | 41.64821, -81.41797 | 16 ft 3 in | Ohio DOT | 27 m |
| I 475 | 41.68892, -83.68486 | 16 ft 4 in | Ohio DOT | 13 m |
| SR 44 | 41.70722, -81.26589 | 14 ft 5 in | Ohio DOT | 26 m |
| SR 2 | 41.74424, -81.21968 | 14 ft 9 in | Ohio DOT | 22 m |
| SR 11 | 41.86629, -80.76261 | 14 ft 7 in | Ohio DOT | 33 m |
| US 281 Business | 34.60102, -98.39037 | 16 ft 5 in | Oklahoma DOT | 13 m |
| South Eastern Avenue | 35.45732, -97.47676 | 17 ft 5 in | Oklahoma DOT | 18 m |
| Frisco Avenue | 35.45779, -95.96627 | 13 ft 9 in | Oklahoma DOT | 16 m |
| Mexico Boulevard | 25.89475, -97.50667 | 14 ft 10 in | Texas DOT | 17 m |
| US 83 | 27.50506, -99.47041 | 16 ft 2 in | Texas DOT | 15 m |
| US 83 | 27.50968, -99.50321 | 16 ft 11 in | Texas DOT | 16 m |
| I 37 | 27.80602, -97.48898 | 15 ft 11 in | Texas DOT | 21 m |
| TX 185 | 28.80306, -96.99079 | 15 ft 1 in | Texas DOT | 14 m |
| TX 35 | 29.41973, -95.22812 | 15 ft 11 in | Texas DOT | 21 m |
| US 87 | 29.43997, -98.50715 | 15 ft 0 in | Texas DOT | 10 m |
| US 87 | 29.44151, -98.51321 | 14 ft 10 in | Texas DOT | 19 m |
| Galveston Road | 29.68157, -95.25233 | 14 ft 5 in | Texas DOT | 23 m |
| Clinton Drive | 29.75701, -95.29452 | 13 ft 10 in | Texas DOT | 9 m |
| Clinton Drive | 29.75722, -95.29371 | 14 ft 2 in | Texas DOT | 9 m |
| TX 36 | 30.32614, -96.51088 | 17 ft 0 in | Texas DOT | 17 m |
| US 290 | 30.33634, -97.36659 | 16 ft 4 in | Texas DOT | 13 m |
| TX 327 | 30.34276, -94.17742 | 15 ft 8 in | Texas DOT | 18 m |
| West Howard Lane | 30.44896, -97.71808 | 18 ft 9 in | Texas DOT | 15 m |
| US 59 Bus | 31.36651, -94.71247 | 16 ft 11 in | Texas DOT | 11 m |
| US 69 | 31.37172, -94.71260 | 15 ft 5 in | Texas DOT | 16 m |
| US 67 | 31.77071, -98.87741 | 16 ft 5 in | Texas DOT | 24 m |
| FM 1882 | 31.83397, -102.38700 | 17 ft 1 in | Texas DOT | 12 m |
| TX 81 | 32.02285, -97.12586 | 14 ft 8 in | Texas DOT | 18 m |
| Loop 323 | 32.34268, -95.34069 | 17 ft 9 in | Texas DOT | 17 m |
| I 20 | 32.48541, -94.49928 | 17 ft 0 in | Texas DOT | 21 m |
| FM 1187 | 32.56564, -97.36194 | 17 ft 11 in | Texas DOT | 26 m |
| US 80 | 32.58332, -95.10466 | 15 ft 5 in | Texas DOT | 16 m |
| I 20 | 32.66544, -97.32691 | 17 ft 4 in | Texas DOT | 23 m |
| Lake June Road | 32.73431, -96.71028 | 14 ft 6 in | Texas DOT | 12 m |
| PGBT | 32.74139, -97.02024 | 18 ft 8 in | Texas DOT | 26 m |
| US 287 | 32.74338, -97.30479 | 17 ft 2 in | Texas DOT | 21 m |
| Bexar Street | 32.74364, -96.75347 | 17 ft 8 in | Texas DOT | 13 m |
| I 30 Express | 32.75960, -97.03846 | 14 ft 9 in | Texas DOT | 8 m |
| I 30 | 32.77060, -96.80138 | 14 ft 11 in | Texas DOT | 15 m |
| I 30 | 32.77204, -96.79936 | 15 ft 5 in | Texas DOT | 14 m |
| North Riverfront Boulevard | 32.77933, -96.81341 | 19 ft 0 in | Texas DOT | 16 m |
| Military Parkway | 32.78371, -96.73322 | 14 ft 8 in | Texas DOT | 14 m |
| Oak Lawn Avenue | 32.80031, -96.81750 | 14 ft 10 in | Texas DOT | 17 m |
| Inwood Road | 32.81235, -96.84876 | 14 ft 0 in | Texas DOT | 13 m |
| North Sowers Road | 32.81505, -96.95234 | 14 ft 3 in | Texas DOT | 7 m |
| TX 360 | 32.81712, -97.05892 | 16 ft 0 in | Texas DOT | 21 m |
| US 377 | 32.83376, -97.26426 | 16 ft 8 in | Texas DOT | 20 m |
| Harry Hines Boulevard | 32.84093, -96.86971 | 14 ft 2 in | Texas DOT | 17 m |
| East Lovers Lane | 32.85099, -96.77078 | 16 ft 8 in | Texas DOT | 19 m |
| North MacArthur Boulevard | 32.87534, -96.96246 | 16 ft 9 in | Texas DOT | 15 m |
| Walnut Hill Lane | 32.88345, -96.75666 | 14 ft 4 in | Texas DOT | 17 m |
| Plano Road | 32.88671, -96.70047 | 14 ft 8 in | Texas DOT | 17 m |
| North Belt Line Road | 32.89215, -96.99116 | 18 ft 4 in | Texas DOT | 27 m |
| DNT | 32.96144, -96.82129 | 15 ft 1 in | Texas DOT | 13 m |
| North Grove Road | 32.96266, -96.71814 | 16 ft 6 in | Texas DOT | 14 m |
| Waterview Parkway | 32.99945, -96.74911 | 16 ft 0 in | Texas DOT | 17 m |
| US 75 | 33.00838, -96.70773 | 16 ft 9 in | Texas DOT | 43 m |
| North Mill Street | 33.05923, -97.00209 | 21 ft 0 in | Texas DOT | 20 m |
| US 69 | 33.12673, -96.13922 | 16 ft 2 in | Texas DOT | 19 m |
| Stonebrook Parkway | 33.13118, -96.83960 | 19 ft 0 in | Texas DOT | 25 m |
| I 30 | 33.16014, -95.10225 | 22 ft 7 in | Texas DOT | 25 m |
| TX 24 | 33.25104, -95.91087 | 14 ft 9 in | Texas DOT | 17 m |
| US 59 | 33.41481, -94.09712 | 16 ft 4 in | Texas DOT | 28 m |
| Avenue A | 33.58219, -101.83642 | 14 ft 8 in | Texas DOT | 18 m |
| Marsha Sharp Freeway | 33.59221, -101.84655 | 14 ft 4 in | Texas DOT | 13 m |
| US 82 | 33.68605, -95.55925 | 14 ft 5 in | Texas DOT | 12 m |
| Spur 503 | 33.72121, -96.55660 | 14 ft 3 in | Texas DOT | 11 m |
| US 87 | 34.53047, -101.77831 | 14 ft 8 in | Texas DOT | 14 m |
| I 27 | 35.01279, -101.90993 | 17 ft 11 in | Texas DOT | 33 m |
| Grant Street | 45.62566, -122.67911 | 17 ft 5 in | Washington State DOT | 11 m |
| South 66th Street | 47.19731, -122.48503 | 13 ft 3 in | Washington State DOT | 13 m |
| Pacific Avenue | 47.23841, -122.43514 | 16 ft 5 in | Washington State DOT | 13 m |
| Ellingson Road | 47.27189, -122.23033 | 15 ft 7 in | Washington State DOT | 11 m |
| North Argonne Road | 47.68025, -117.28289 | 16 ft 5 in | Washington State DOT | 19 m |
| East Grace Avenue | 47.68294, -117.36438 | 15 ft 2 in | Washington State DOT | 11 m |
