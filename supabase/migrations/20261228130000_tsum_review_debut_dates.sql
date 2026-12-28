begin;
select pg_catalog.pg_advisory_xact_lock(158492111, 1);

do $$
declare
  reviews constant jsonb := $reviews$
  [
    {"name":"スティッチ","date":"2014-01-29","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/36708609.html","https://xn--bdka7fb.jp/2051.html","https://www.tsumtsum.app/tsum/stitch/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"スクランプ","date":"2014-01-29","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2799.html","https://www.tsumtsum.app/tsum/scramp/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"レディ","date":"2014-01-29","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2793.html","https://www.tsumtsum.app/tsum/lady/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ペリー","date":"2014-01-29","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/2787.html","links":["https://xn--bdka7fb.jp/2787.html","https://www.tsumtsum.app/tsum/perry/"],"note":"個別記事に初期ツムと明記。","available_by":null},
    {"name":"ウッディ","date":"2014-01-29","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2428.html","https://www.tsumtsum.app/tsum/woody/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"バズ・ライトイヤー","date":"2014-01-29","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2791.html","https://www.tsumtsum.app/tsum/buzz/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"リトル・グリーン・メン","date":null,"expected":null,"confidence":"earliest_documented","url":"https://xn--bdka7fb.jp/9050.html","links":["https://xn--bdka7fb.jp/9050.html","https://xn--bdka7fb.jp/2801.html","https://www.tsumtsum.app/tsum/littlegreenmen/"],"note":"2014年7月11日からビンゴ4枚目で入手可能。別経路の友だち招待開始日を確定できず、初登場の日・月は未登録。","available_by":"2014-07-11"},
    {"name":"マイク","date":"2014-01-29","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2053.html","https://www.tsumtsum.app/tsum/mike/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ジャック","date":"2014-01-29","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/998.html","links":["https://xn--bdka7fb.jp/998.html","https://www.tsumtsum.app/tsum/jack/"],"note":"入手可能期間の冒頭に初期ツムと明記。後日の確率アップは除外。","available_by":null},
    {"name":"ゼロ","date":"2014-01-29","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/218.html","links":["https://xn--bdka7fb.jp/218.html","https://www.tsumtsum.app/tsum/zero/"],"note":"入手可能期間の冒頭に初期ツムと明記。後日の復活は除外。","available_by":null},
    {"name":"ダンボ","date":"2014-03-04","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2789.html","https://www.tsumtsum.app/tsum/dumbo/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ティンカー・ベル","date":"2014-03-04","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2000.html","https://www.tsumtsum.app/tsum/tinkerbell/"],"note":"一覧に2014年3月4日、個別記事に2014年3月追加と記載。2015年3月1日は別ツムのベル。","available_by":null},
    {"name":"アリス","date":"2014-03-31","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2785.html","https://www.tsumtsum.app/tsum/alice/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"白うさぎ","date":"2014-03-31","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/351.html","https://www.tsumtsum.app/tsum/whiterabbit/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"チェシャ猫","date":"2014-03-31","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2797.html","https://www.tsumtsum.app/tsum/cheshirecat/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ヤングオイスター","date":"2014-04-10","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/1836.html","links":["https://xn--bdka7fb.jp/1836.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/youngoyster/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"オラフ","date":"2014-04-23","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2049.html","https://www.tsumtsum.app/tsum/olaf/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"バンビ","date":"2014-05-12","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2795.html","https://www.tsumtsum.app/tsum/bambi/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"とんすけ","date":"2014-05-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/1652.html","links":["https://xn--bdka7fb.jp/1652.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/thumper/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ミス・バニー","date":"2014-05-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/1571.html","links":["https://xn--bdka7fb.jp/1571.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/missbunny/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"マレフィセント","date":"2014-06-16","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/809.html","links":["https://xn--bdka7fb.jp/809.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/maleficent/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"オズワルド","date":"2014-06-10","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/9050.html","links":["https://xn--bdka7fb.jp/9050.html","https://xn--bdka7fb.jp/2047.html","https://xn--bdka7fb.jp/795.html","https://www.tsumtsum.app/tsum/oswald/"],"note":"最初の入手経路であるビンゴ2枚目の開始日。","available_by":null},
    {"name":"アナ","date":"2014-06-30","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/536.html","links":["https://xn--bdka7fb.jp/536.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/anna/"],"note":"初回確率アップの6月30日を採用。11月13日は再度の確率アップ。","available_by":null},
    {"name":"アリエル","date":"2014-09-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/905.html","https://www.tsumtsum.app/tsum/ariel/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"フランダー","date":"2014-09-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/941.html","https://www.tsumtsum.app/tsum/flounder/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"セバスチャン","date":"2014-09-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/923.html","https://www.tsumtsum.app/tsum/sebastian/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"サンタジャック","date":"2014-10-10","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/1749.html","links":["https://xn--bdka7fb.jp/1749.html","https://www.tsumtsum.app/tsum/jackx/"],"note":"最初のイベント報酬の入手可能期間の開始日。","available_by":null},
    {"name":"サリー（ナイトメア）","date":"2014-10-17","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/1603.html","links":["https://xn--bdka7fb.jp/1603.html","https://www.tsumtsum.app/tsum/sallynbc/"],"note":"ナイトメア版の初回入手可能日。モンスターズ・インク版と別。","available_by":null},
    {"name":"かぼちゃミッキー","date":"2014-10-10","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/1453.html","links":["https://xn--bdka7fb.jp/1453.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/mickeyh/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"かぼちゃミニー","date":"2014-10-10","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/1455.html","links":["https://xn--bdka7fb.jp/1455.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/minnieh/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"スヴェン","date":"2014-11-13","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2113.html","https://www.tsumtsum.app/tsum/sven/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"パスカル","date":"2014-11-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/1856.html","https://www.tsumtsum.app/tsum/pascal/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"クリスマスミッキー","date":"2014-12-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/42133330.html","https://xn--bdka7fb.jp/2486.html","https://www.tsumtsum.app/tsum/mickeyx/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"クリスマスミニー","date":"2014-12-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/42133330.html","https://xn--bdka7fb.jp/2504.html","https://www.tsumtsum.app/tsum/minniex/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"クリスマスドナルド","date":"2014-12-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/42133330.html","https://xn--bdka7fb.jp/2555.html","https://www.tsumtsum.app/tsum/donaldx/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"クリスマスデイジー","date":"2014-12-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/42133330.html","https://xn--bdka7fb.jp/2520.html","https://www.tsumtsum.app/tsum/daisyx/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"クリスマスグーフィー","date":"2014-12-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/42133330.html","https://xn--bdka7fb.jp/2557.html","https://www.tsumtsum.app/tsum/goofyx/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"クリスマスプルート","date":"2014-12-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/42133330.html","https://xn--bdka7fb.jp/2559.html","https://www.tsumtsum.app/tsum/plutox/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ベイマックス","date":"2014-12-16","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/2803.html","https://www.tsumtsum.app/tsum/baymax/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ジェシー","date":"2015-01-12","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/3628.html","https://www.tsumtsum.app/tsum/jessie/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ロッツォ","date":"2015-01-12","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/3618.html","https://www.tsumtsum.app/tsum/lotso/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"バレンタインミニー","date":"2015-02-04","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/4010.html","links":["https://xn--bdka7fb.jp/4010.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/minniev/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"バレンタインデイジー","date":"2015-02-04","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/4012.html","links":["https://xn--bdka7fb.jp/4012.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/daisyv/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ソーサラーミッキー","date":"2015-02-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/43540529.html","https://xn--bdka7fb.jp/3949.html","https://www.tsumtsum.app/tsum/mickeys/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"野獣","date":"2015-03-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/4398.html","links":["https://xn--bdka7fb.jp/4398.html","https://linegame-official.blog.jp/archives/43617975.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/beast/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"メーター","date":"2015-07-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/6816.html","https://www.tsumtsum.app/tsum/mater/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ランドール","date":"2015-07-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/6838.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ロマンスアリエル","date":"2015-08-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/7190.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"アラジン","date":"2015-09-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/7833.html","links":["https://xn--bdka7fb.jp/7833.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ホーンハットミッキー","date":"2015-10-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/8476.html","links":["https://xn--bdka7fb.jp/8476.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"キャットハットミニー","date":"2015-10-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/8478.html","links":["https://xn--bdka7fb.jp/8478.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"かぼちゃチップ","date":"2015-10-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/8482.html","links":["https://xn--bdka7fb.jp/8482.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"おばけデール","date":"2015-10-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/8480.html","links":["https://xn--bdka7fb.jp/8480.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ほねほねプルート","date":"2015-10-09","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/8730.html","links":["https://xn--bdka7fb.jp/8730.html","https://www.tsumtsum.app/tsum/plutoh2015/"],"note":"個別記事の追加日と初回イベント開始日が一致。","available_by":null},
    {"name":"コンサートミッキー","date":"2015-11-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/9169.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ピノキオ","date":"2015-11-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/9167.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ルーク","date":"2015-12-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/47059939.html","https://xn--bdka7fb.jp/10097.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"レイア姫","date":"2015-12-26","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/11029.html","links":["https://xn--bdka7fb.jp/11029.html","https://linegame-official.blog.jp/archives/47289022.html"],"note":"公式告知と個別記事にある初回イベントの報酬。","available_by":null},
    {"name":"R2-D2","date":"2015-12-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/47059939.html","https://xn--bdka7fb.jp/10101.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"C-3PO","date":"2015-12-08","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/10495.html","links":["https://xn--bdka7fb.jp/10495.html","https://linegame-official.blog.jp/archives/47059939.html"],"note":"初回のスター・ウォーズイベント第1弾の報酬。第2弾と翌年の配布は除外。","available_by":null},
    {"name":"ヨーダ","date":"2015-12-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/47059939.html","https://xn--bdka7fb.jp/10099.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ダース・ベイダー","date":"2015-12-08","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/10404.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"BB-8","date":"2015-12-18","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/10778.html","links":["https://xn--bdka7fb.jp/10778.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"スフレ","date":"2016-01-09","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/11889.html","links":["https://xn--bdka7fb.jp/11889.html"],"note":"個別記事の追加日・再登場日表にある最初のログイン報酬開始日。","available_by":null},
    {"name":"マックス","date":"2016-01-22","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/12114.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"女王","date":"2016-04-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/14464.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"マレフィセントドラゴン","date":"2016-04-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/14462.html","links":["https://xn--bdka7fb.jp/14462.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ブライドラプンツェル","date":"2016-02-02","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/12463.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"アーロ","date":"2016-03-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/13986.html","links":["https://xn--bdka7fb.jp/13986.html","https://xn--bdka7fb.jp/638.html"],"note":"初登場を明記した第11弾ピックアップの開始日。記事冒頭の2015年表記は同記事の入手履歴と一覧に反する。","available_by":null},
    {"name":"シンバ","date":"2016-03-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/48029979.html","https://xn--bdka7fb.jp/13396.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ナラ","date":"2016-03-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://linegame-official.blog.jp/archives/48029979.html","https://xn--bdka7fb.jp/13398.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ザズー","date":"2016-03-08","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/13719.html","links":["https://xn--bdka7fb.jp/13719.html","https://linegame-official.blog.jp/archives/48029979.html","https://www.tsumtsum.app/tsum/zazu/"],"note":"公式の初回イベントと個別記事の追加日が一致。","available_by":null},
    {"name":"うさぎどん","date":"2016-04-16","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/14880.html","https://www.tsumtsum.app/tsum/brerrabbit/"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"マッドハッター","date":"2016-07-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/17986.html","links":["https://xn--bdka7fb.jp/17986.html","https://linegame-official.blog.jp/archives/48981830.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"3月うさぎ","date":"2016-07-08","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/18267.html","links":["https://xn--bdka7fb.jp/18267.html","https://linegame-official.blog.jp/archives/49034657.html","https://www.tsumtsum.app/tsum/marchhare/"],"note":"初回イベントの報酬。個別記事は登場日、公式告知は開催と報酬を確認。","available_by":null},
    {"name":"クラッシュ","date":"2016-08-05","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/19283.html","links":["https://xn--bdka7fb.jp/19283.html","https://linegame-official.blog.jp/archives/49240882.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"プリンス・チャーミング","date":"2016-06-10","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/16632.html","links":["https://xn--bdka7fb.jp/16632.html","https://linegame-official.blog.jp/archives/48813622.html","https://www.tsumtsum.app/tsum/charming/"],"note":"初回のシンデレライベントの報酬。","available_by":null},
    {"name":"デイヴィ・ジョーンズ","date":"2016-09-08","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/20410.html","links":["https://xn--bdka7fb.jp/20410.html","https://linegame-official.blog.jp/archives/49494807.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"クルエラ","date":"2016-10-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/21899.html","links":["https://xn--bdka7fb.jp/21899.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"フック船長","date":"2016-10-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/21902.html","links":["https://xn--bdka7fb.jp/21902.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ジャファー","date":"2016-10-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/21883.html","links":["https://xn--bdka7fb.jp/21883.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ジョーカーグーフィー","date":"2016-10-12","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/21921.html","links":["https://xn--bdka7fb.jp/21921.html","https://linegame-official.blog.jp/archives/49752292.html","https://www.tsumtsum.app/tsum/goofyh2016/"],"note":"ヴィランズの初回イベント報酬の追加日。","available_by":null},
    {"name":"パレードミッキー","date":"2016-11-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/23477.html","links":["https://xn--bdka7fb.jp/23477.html","https://linegame-official.blog.jp/archives/49955799.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"蒸気船ミッキー","date":"2016-11-08","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/23817.html","links":["https://xn--bdka7fb.jp/23817.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"蒸気船ピート","date":"2016-11-08","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/23828.html","links":["https://xn--bdka7fb.jp/23828.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ジェダイルーク","date":"2016-12-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/25097.html","links":["https://xn--bdka7fb.jp/25097.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ハン・ソロ","date":"2016-12-08","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/25489.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"チューバッカ","date":"2016-12-08","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/25499.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"K-2SO","date":"2016-12-01","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/25105.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"デス・トルーパー","date":"2016-12-08","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/25529.html","links":["https://xn--bdka7fb.jp/25529.html","https://linegame-official.blog.jp/archives/50176647.html"],"note":"個別資料の最初の入手期間と公式開催告知を照合。","available_by":null},
    {"name":"スクルージ","date":"2016-12-22","expected":null,"confidence":"guide_listing","url":"https://xn--bdka7fb.jp/638.html","links":["https://xn--bdka7fb.jp/638.html","https://xn--bdka7fb.jp/26071.html"],"note":"攻略一覧の初期・追加日または初回の限定期間。日単位の独立した告知は照合できていない。","available_by":null},
    {"name":"ハッピー白雪姫","date":"2017-12-07","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/52004.html","links":["https://xn--bdka7fb.jp/52004.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"王子","date":"2017-12-07","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/52013.html","links":["https://xn--bdka7fb.jp/52013.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"コグスワース","date":"2018-01-15","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/53638.html","links":["https://xn--bdka7fb.jp/53638.html","https://linegame-official.blog.jp/archives/52651444.html"],"note":"初回ログインボーナスの最短入手日。キャンペーン自体の開始日とは区別。","available_by":null},
    {"name":"フレディ ’75","date":"2020-01-07","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/101080.html","links":["https://xn--bdka7fb.jp/101080.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"パイロットルーク＆R2-D2","date":"2022-05-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/139741.html","links":["https://xn--bdka7fb.jp/139741.html","https://linegame-official.blog.jp/archives/59251146.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"クワイ＝ガン・ジン","date":"2024-05-08","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/165132.html","links":["https://xn--bdka7fb.jp/165132.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"スポーティーマックス","date":"2024-12-25","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/172421.html","links":["https://xn--bdka7fb.jp/172421.html","https://xn--bdka7fb.jp/172763.html","https://www.tsumtsum.app/tsum/maxprize/"],"note":"アイテムストアへの掲載開始日。メダルを集めて最短で交換できた日は12月30日。","available_by":null},
    {"name":"ドナルド＋","date":"2025-03-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/175397.html","links":["https://xn--bdka7fb.jp/175397.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ミッキー＋","date":"2025-03-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/175393.html","links":["https://xn--bdka7fb.jp/175393.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"アリス＋","date":"2025-04-11","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/176331.html","links":["https://xn--bdka7fb.jp/176331.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ストームトルーパー＋","date":"2025-05-14","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/177400.html","links":["https://xn--bdka7fb.jp/177400.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ライトニング・マックイーン＋","date":"2025-06-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/178482.html","links":["https://xn--bdka7fb.jp/178482.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"プルート＋","date":"2025-07-13","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/179454.html","links":["https://xn--bdka7fb.jp/179454.html","https://xn--bdka7fb.jp/179461.html"],"note":"追加告知と個別記事冒頭が7月13日。個別記事の7月3日と一覧の6月12日は採用しない。","available_by":null},
    {"name":"アリエル＋","date":"2025-08-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/180672.html","links":["https://xn--bdka7fb.jp/180672.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"マリンデイジー","date":"2025-08-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/179816.html","links":["https://xn--bdka7fb.jp/179816.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"シンバ＋","date":"2025-09-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/181703.html","links":["https://xn--bdka7fb.jp/181703.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ラプンツェル＋","date":"2026-01-10","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/198086.html","links":["https://xn--bdka7fb.jp/198086.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"デイジー＋","date":"2026-01-10","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/198090.html","links":["https://xn--bdka7fb.jp/198090.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ソラ＋","date":"2026-02-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/199152.html","links":["https://xn--bdka7fb.jp/199152.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"コナン＋","date":"2026-03-01","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/199688.html","links":["https://xn--bdka7fb.jp/199688.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/conanplus/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"メイベル＋","date":"2026-04-13","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/201122.html","links":["https://xn--bdka7fb.jp/201122.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"マンダロリアン＋","date":"2026-05-22","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/202198.html","links":["https://xn--bdka7fb.jp/202198.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"グローグー＋","date":"2026-05-22","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/202201.html","links":["https://xn--bdka7fb.jp/202201.html","https://xn--bdka7fb.jp/638.html"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ジェシー＋","date":"2026-07-11","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/203958.html","links":["https://xn--bdka7fb.jp/203958.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/jessieplus/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"おしりまんまるプー＋","date":"2026-08-01","expected":null,"confidence":"official_and_guide","url":"https://xn--bdka7fb.jp/204450.html","links":["https://xn--bdka7fb.jp/204450.html","https://linegame-official.blog.jp/archives/63376613.html","https://www.tsumtsum.app/tsum/poohplus/"],"note":"公式告知に8月1日の参加報酬と明記。8月3日開始のイベントは別の入手経路。","available_by":null},
    {"name":"ティンカーベル＋","date":"2026-08-13","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/204951.html","links":["https://xn--bdka7fb.jp/204951.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/tinkerbellplus/"],"note":"個別記事の追加日と冒頭が8月13日。一覧の7月11日は採用しない。","available_by":null},
    {"name":"マリー＋","date":"2026-09-13","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/206021.html","links":["https://xn--bdka7fb.jp/206021.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/marieplus/"],"note":"個別の追加日または登場期間を一覧と照合。","available_by":null},
    {"name":"ダンボ＋","date":"2026-10-12","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/207090.html","links":["https://xn--bdka7fb.jp/207090.html","https://xn--bdka7fb.jp/207097.html","https://www.tsumtsum.app/tsum/dumboplus/"],"note":"追加告知と個別記事の追加欄が10月12日。個別記事冒頭の10月11日は採用しない。","available_by":null},
    {"name":"魔法使いの弟子ミッキー＋","date":"2026-11-18","expected":null,"confidence":"guide_detail","url":"https://xn--bdka7fb.jp/208124.html","links":["https://xn--bdka7fb.jp/208124.html","https://xn--bdka7fb.jp/638.html","https://www.tsumtsum.app/tsum/mickeysplus/"],"note":"個別記事の追加日、登場期間、本文が11月18日。一覧の11月7日は採用しない。","available_by":null},
    {"name":"カラフルミッキー＆フレンズ〈セット〉","date":"2024-01-04","expected":"2023-01-04","confidence":"guide_announced","url":"https://xn--bdka7fb.jp/161320.html","links":["https://xn--bdka7fb.jp/161320.html","https://xn--bdka7fb.jp/161335.html","https://xn--bdka7fb.jp/638.html"],"note":"月次の新ツム告知と個別記事冒頭が2024年1月4日。個別記事の表にある2023年は誤記と判断。","available_by":null}
  ]
  $reviews$::jsonb;
  entry record;
  current tsum_private.master;
  proof jsonb;
begin
  insert into tsum_private.catalog_completion_backup(payload)
  select jsonb_build_object(
    'migration', 'tsum_review_debut_dates',
    'accounts', coalesce((select jsonb_agg(to_jsonb(a) order by user_id) from tsum_private.account a), '[]'),
    'progress', coalesce((select jsonb_agg(to_jsonb(p) order by user_id, tsum_id) from tsum_private.progress p), '[]'),
    'operations', coalesce((select jsonb_agg(to_jsonb(o) order by user_id, id) from tsum_private.operations o), '[]'),
    'play_logs', coalesce((select jsonb_agg(to_jsonb(l) order by user_id, id) from tsum_private.play_logs l), '[]'),
    'gacha_plans', coalesce((select jsonb_agg(to_jsonb(p) order by user_id, id) from tsum_private.gacha_plans p), '[]'),
    'master', coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from tsum_private.master m
      where exists (select 1 from jsonb_array_elements(reviews) r where r ->> 'name' = m.name)), '[]'),
    'source_records', coalesce((select jsonb_agg(to_jsonb(t) order by t.id) from tsum_private.source_records t
      join tsum_private.master m using (id)
      where exists (select 1 from jsonb_array_elements(reviews) r where r ->> 'name' = m.name)), '[]')
  );

  for entry in select * from jsonb_to_recordset(reviews) as r(
    name text, date date, expected date, confidence text, url text, links jsonb, note text, available_by date
  )
  loop
    select * into current from tsum_private.master where name = entry.name;
    if not found then continue; end if;
    if entry.date is not null and current.release_date is not null
      and current.release_date is distinct from entry.expected and current.release_date is distinct from entry.date then
      raise exception 'Reviewed debut date conflicts with a concurrent change for %', entry.name;
    end if;

    if entry.date is not null and current.release_date is distinct from entry.date then
      update tsum_private.master
      set release_date = entry.date, updated_at = clock_timestamp()
      where id = current.id;
    end if;

    proof := jsonb_build_object(
      'source', 'reviewed-release-date', 'publisher', 'tsum-guide-jp', 'url', entry.url,
      'event', 'catalog', 'date', entry.date, 'category', 'unknown', 'steps', null,
      'level', null, 'collectionOrder', null, 'confidence', entry.confidence,
      'links', entry.links, 'verification', entry.note, 'availableBy', entry.available_by
    );
    insert into tsum_private.source_records as trace(id, skill_max, last_return, proofs, conflicts)
    values (current.id, null, null, jsonb_build_array(proof), '[]'::jsonb)
    on conflict (id) do update set proofs = jsonb_build_array(proof) || (
      select coalesce(jsonb_agg(p.value order by p.priority, p.pos), '[]'::jsonb)
      from (
        select value, pos, case when value ->> 'source' = 'user-provided-growth-review' then 0 else 1 end priority
        from jsonb_array_elements(trace.proofs) with ordinality item(value, pos)
        where value ->> 'source' is distinct from 'reviewed-release-date'
        order by priority, pos limit 35
      ) p
    );
  end loop;
end;
$$;

create or replace function public.tsum_catalog() returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
begin
  if not tsum_private.is_owner() then raise insufficient_privilege using message = '利用登録された本人のみ利用できます。'; end if;
  return jsonb_build_object(
    'rows', coalesce((select jsonb_agg(
      (to_jsonb(m) - 'name_key' - 'alias_keys') ||
      case when m.release_date is null then coalesce(
        (select jsonb_build_object('available_by', min(proof ->> 'availableBy'))
         from tsum_private.source_records t cross join lateral jsonb_array_elements(t.proofs) as proof
         where t.id = m.id and proof ->> 'source' = 'reviewed-release-date'
         having min(proof ->> 'availableBy') is not null),
        '{}'::jsonb) else '{}'::jsonb end
      order by m.release_date nulls last, m.id) from tsum_private.master m), '[]'::jsonb),
    'runs', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from
      (select * from tsum_private.sync_runs order by created_at desc limit 20) r), '[]'::jsonb),
    'candidates', coalesce((select jsonb_agg(to_jsonb(c)) from
      (select c.*, r.created_at from tsum_private.sync_candidates c join tsum_private.sync_runs r using(id)
       where r.id in (select id from tsum_private.sync_runs where status = 'applied' order by created_at desc limit 1)
       order by c.status desc, c.row_key limit 200) c), '[]'::jsonb));
end;
$$;

commit;
