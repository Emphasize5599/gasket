# kills while adding; the next run must give the same file. usage: kill.sh <old.tar> <list>
set -e; M=/mnt/k.tar; D="node umbrel-store/gasket-valhalla/bans.js $M $2 /mnt/k.undo"
sudo chmod 777 /mnt; cp $1 $M; s=$(stat -c %s $M); t0=$(date +%s%N); $D >/dev/null; full=$(( ($(date +%s%N)-t0)/1000000 )); want=$(md5sum <$M); echo "a full run: $full ms"
for n in 1 2 3 4 5 6; do $D undo >/dev/null; $D >/dev/null & p=$!; while [ $(stat -c %s $M) -le $s ] && kill -0 $p 2>/dev/null; do sleep .02; done; sleep .$((RANDOM%9)); kill -9 $p 2>/dev/null || true; wait $p 2>/dev/null || true
 at=$(stat -c %s $M); undo=$(test -f /mnt/k.undo && echo yes); $D >/dev/null; [ "$(md5sum <$M)" = "$want" ] && echo "killed after $(( (at-s)/1000000 )) MB (undo file: $undo): recovered, same file"; done
$D undo; cmp $M $1 && echo "undo: byte for byte the 0.1.1 map"; rm -f $M
