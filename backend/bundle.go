//go:build bundle

package main

import (
	"embed"
	"io/fs"
	"net/http"
)

//go:embed dist
var web embed.FS

func init() {
	root, err := fs.Sub(web, "dist")
	if err != nil {
		panic(err)
	}
	clientFiles = func(string) http.FileSystem { return http.FS(root) }
}
