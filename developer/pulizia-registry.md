# Comandi pulizia registry git

[Indice della guida](README.md)

> Per i tag di build effimeri (`client-<branch>-<data>`/`server-<branch>-<data>`)
> lo strumento primario è il workflow **`cleanup-build-tags.yml`** (vedi
> [Versioning e tag Git](versioning-e-tag.md)), che ripulisce sia i tag Git sia
> le immagini Docker rispettando `preserve_latest`. Il comando sotto copre un
> caso diverso e più raro: immagini rimaste **senza nessun tag** (es. dopo un
> push fallito a metà, o un digest orfano).

Dopo aver installato gh ed eseguito la login con questo comando si eliminano tutte le immagini che non hanno tag

```bash
PAGER=cat; PACKAGE="k9-server"; gh api "/user/packages/container/$PACKAGE/versions" --paginate \
  | jq -r '.[] | select(.metadata.container.tags | length == 0) | .id' \
  | while read -r id; do
      echo "Deleting version $id"
      gh api -X DELETE "/user/packages/container/$PACKAGE/versions/$id"
    done
```
