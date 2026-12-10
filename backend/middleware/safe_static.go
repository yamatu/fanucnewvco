package middleware

import (
	"net/http"
	"os"
	"path"
	"strings"

	"github.com/gin-gonic/gin"
)

// SafeUploadFS wraps an http.FileSystem to block directory listings and dotfiles
// (such as .imports/, .gitkeep, or hidden temporary files) under /uploads/.
type SafeUploadFS struct {
	Root http.FileSystem
}

func (s SafeUploadFS) Open(name string) (http.File, error) {
	cleaned := path.Clean("/" + name)
	for _, seg := range strings.Split(strings.TrimPrefix(cleaned, "/"), "/") {
		if seg == "" {
			continue
		}
		if strings.HasPrefix(seg, ".") || seg == ".." {
			return nil, os.ErrNotExist
		}
	}
	f, err := s.Root.Open(cleaned)
	if err != nil {
		return nil, err
	}
	stat, err := f.Stat()
	if err != nil {
		_ = f.Close()
		return nil, err
	}
	if stat.IsDir() {
		_ = f.Close()
		return nil, os.ErrNotExist
	}
	return f, nil
}

// UploadSecurityHeadersMiddleware prevents MIME sniffing and script execution on served uploads.
func UploadSecurityHeadersMiddleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("Content-Security-Policy", "default-src 'none'; sandbox")
		c.Next()
	}
}
