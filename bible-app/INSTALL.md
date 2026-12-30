# Putting the Bible app on cPanel

You need PHP 8.1 or newer with the `pdo_sqlite` extension.

1. In cPanel open **Domains** and create `bible.cloudboundit.com`. Note its document root (its folder).
2. In **MultiPHP Manager** or **Select PHP Version**, set that domain to PHP 8.1 or newer. If there is an extensions list, tick `pdo_sqlite`.
3. In **File Manager** open the domain's folder, upload `bible-app.zip` and extract it there. `index.html` must sit directly in that folder. Then delete the zip.
4. In **SSL/TLS Status** run AutoSSL for the domain and wait for the certificate. The app always uses https.
5. Open https://bible.cloudboundit.com, create an account and mark a night as read. Sign in on a second device to check that it shows there too.
6. Test "I forgot my password". If no email arrives, look in spam, then in cPanel's **Track Delivery** and **Email Deliverability**.

**Backups:** accounts are in `bible-data/bible.sqlite` in your home folder, outside the website. Include that folder in your backups. It is created on first use.

**If sign in does not appear:** look at the `error_log` file in the domain's folder. The usual causes are an old PHP version or a missing `pdo_sqlite`.

**Updating:** upload the new files over the old ones. Accounts are not touched.

**Changing stories:** edit the text files in `nights/`. The seven lines of each night are explained in `index.html`.
