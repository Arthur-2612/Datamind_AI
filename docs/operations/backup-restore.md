# Backup e restauração

Os dados do DataMind AI ficam em dois lugares, e o backup copia os dois:

| O quê                                              | Onde                          | No backup         |
| -------------------------------------------------- | ----------------------------- | ----------------- |
| contas, projetos, análises, resultados, auditoria  | banco PostgreSQL              | `database.dump`   |
| arquivos enviados, versões dos datasets, modelos   | volume `storage`              | `storage.tar.gz`  |
| senhas e chaves da instalação                      | `.env`                        | **não**           |
| certificados do HTTPS                              | volume `caddy-data`           | não (o Caddy pede outros) |
| contadores dos limites de uso                      | Redis (só em memória)         | não precisa       |

## Fazer um backup

```bash
infrastructure/scripts/backup.sh
```

Sem argumento, grava em `./backups/<data e hora>/` (pasta fora do Git). Para
outro lugar, passe a pasta:

```bash
infrastructure/scripts/backup.sh /mnt/backups/datamind
```

O sistema continua no ar. O script copia primeiro o banco e depois os
arquivos: um arquivo enviado nesse meio-tempo pode ir para o `.tar.gz` sem
linha no banco (fica sobrando, sem efeito). O contrário, uma linha sem o
arquivo, não acontece, porque o upload grava o arquivo antes da linha.

A pasta do backup só pode ser lida pelo seu usuário (`chmod 700`): ela tem
os dados de todas as pessoas. O `SHA256SUMS` permite conferir depois que
nada se corrompeu.

### Todo dia, sozinho

Um exemplo com o `cron` do servidor, às 3h, guardando os últimos 14 dias:

```bash
crontab -e
```

```
0 3 * * * cd /caminho/datamind_ai && infrastructure/scripts/backup.sh /mnt/backups/datamind >> /var/log/datamind-backup.log 2>&1 && find /mnt/backups/datamind -mindepth 1 -maxdepth 1 -type d -mtime +14 -exec rm -rf {} +
```

Guarde cópias **fora do servidor** também (outro disco, outra máquina ou um
armazenamento de objetos): um backup no mesmo disco não protege contra a
perda do disco.

## Restaurar

```bash
infrastructure/scripts/restore.sh backups/20261222T030000Z
```

O script:

1. confere o `SHA256SUMS` e para se algum arquivo não bater;
2. pede que você digite `restore` (ou aceita `--yes`, para scripts);
3. para o Caddy, o frontend e a API;
4. apaga e recria o banco e carrega a cópia numa transação só: se algo
   falhar no meio, o banco não fica pela metade;
5. troca todo o conteúdo do volume `storage` pelo do backup;
6. sobe tudo de novo; o `migrate` atualiza um backup de uma versão mais
   antiga.

**Atenção:** tudo o que foi feito depois do backup se perde.

Para restaurar em outro servidor, instale como em [deploy.md](deploy.md)
usando o **mesmo** `.env` guardado à parte. Com outro `JWT_SECRET_KEY`, os
dados voltam iguais, só que todas as sessões caem e as pessoas entram de
novo.

## Teste a restauração

Um backup que nunca foi restaurado é uma esperança, não um backup. A CI faz
isso a cada push (cria uma conta, faz o backup, apaga os volumes, restaura e
entra com a conta). Faça também de vez em quando numa máquina de teste:
restaure o backup mais recente, entre com uma conta e abra um dataset.
