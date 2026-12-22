import fs from 'node:fs'

export default function isFile(path: string): Promise<boolean> {
    return new Promise((resolve, reject) => {
        fs.stat(path, (err, stat) => {
            if (err) {
                // ENOTDIR: a path below a regular file, as in `a.txt/b`.
                if (err.code === 'ENOENT' || err.code === 'ENOTDIR') {
                    resolve(false)
                } else {
                    reject(err)
                }
            } else {
                resolve(stat.isFile())
            }
        })
    })
}
