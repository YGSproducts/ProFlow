#!/bin/sh
# Stamps one version on every file link, so a phone never mixes old and new files. Run before each commit to main.
v=$(date +%Y%m%d%H%M%S)
sed -i -E "s#((js|css)/[a-z]+\.(js|css))(\?v=[0-9]+)?\"#\1?v=$v\"#g" index.html
sed -i -E "s#(from '\./[a-z]+\.js)(\?v=[0-9]+)?'#\1?v=$v'#g" js/*.js
