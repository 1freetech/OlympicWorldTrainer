# Where these assets come from

The body mesh, body shapes, expressions, skins, eyes, teeth, hair, brows, lashes, shoes and the spectators' clothes come from
[MakeHuman](https://github.com/makehumancommunity/makehuman). The MakeHuman team released the assets bundled with
the program under **CC0 1.0** (public domain dedication); see `LICENSE.md` in that repository. Some older copies of
the same files still carry the earlier AGPL header; the CC0 release covers the bundled items used here. No
community-contributed MakeHuman assets are used.

Changes made here (`tools/build_athletes.py`): the mesh and shapes were reduced and packed into `human.bin`, the
skeleton was cut to 54 bones, textures were resized and recompressed, the skin normal map was derived from the skin
photographs, and a side mark on the shoe texture was painted over.

`crowd.webp` was rendered from those same models with `tools/bake_crowd.js`.
