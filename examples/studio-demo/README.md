# Studio demo

[Agora Studio](../../studio/README.md) over a made-up fabric, so you can see what it does before
you have a fabric of your own.

```sh
make studio-demo        # from the repo root: builds the page and serves it on http://127.0.0.1:4173
```

![Studio showing the sample fabric](studio-demo.jpg)

**Everything on the page is sample data.** The participants are the cast in
[`../local-inference/configs/whole-cast.studio.json`](../local-inference/configs/whole-cast.studio.json),
read the way Studio reads any config. Nothing is running or dialled: `src/sample.ts` scripts how
each peer answers (one drops out for a while and comes back) and what passes between them.

Studio itself still ships empty. This page is a host around it, and it shows the parts a host
supplies: the config, a probe that reports each connection, and the exchange records to draw. To see
your own fabric, hand the same props your own.

The built page is `dist/`, static files that work from any path on any web server.
