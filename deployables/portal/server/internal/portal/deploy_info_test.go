package portal

import (
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDeployInfoOnShellEnvMarkerOnlyOutsideProduction(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<!doctype html><html><body></body></html>"), 0600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("BUILD_COMMIT", `abc"<test>`)
	for _, label := range []string{"", "prod", "dev", "test", "preview"} {
		t.Run(label, func(t *testing.T) {
			a := App{Config: Config{StaticDir: dir, EnvLabel: label}}
			w := httptest.NewRecorder()
			a.serveIndex(w, httptest.NewRequest("GET", "/", nil))
			body := w.Body.String()
			nonprod := label == "dev" || label == "test" || label == "preview"
			if !strings.Contains(body, "data-deploy-time=") || strings.Contains(body, "data-env=") != nonprod {
				t.Fatalf("unexpected metadata: %s", body)
			}
			if !strings.Contains(body, `abc&#34;&lt;test&gt;`) {
				t.Fatalf("commit not escaped: %s", body)
			}
		})
	}
}

// A previous shell's file timestamp cannot validate process-specific metadata.
func TestDeployInfoIgnoresFileModificationValidators(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<html></html>"), 0600); err != nil {
		t.Fatal(err)
	}
	a := App{Config: Config{StaticDir: dir, EnvLabel: "test"}}
	req := httptest.NewRequest("GET", "/", nil)
	req.Header.Set("If-Modified-Since", "Wed, 21 Oct 2099 07:28:00 GMT")
	w := httptest.NewRecorder()
	a.serveIndex(w, req)
	if w.Code != 200 || !strings.Contains(w.Body.String(), "data-deploy-time=") || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("unexpected response: status=%d headers=%v body=%s", w.Code, w.Header(), w.Body.String())
	}
}

func TestPublicFaviconMatchesEnvironment(t *testing.T) {
	dir := t.TempDir()
	for _, name := range []string{"favicon.svg", "favicon-dev.svg", "favicon-preview.svg", "favicon-test.svg"} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(name), 0600); err != nil {
			t.Fatal(err)
		}
	}
	for label, want := range map[string]string{
		"": "favicon.svg", "prod": "favicon.svg", "dev": "favicon-dev.svg",
		"test": "favicon-test.svg", "preview": "favicon-preview.svg",
	} {
		t.Run(label, func(t *testing.T) {
			a := App{Config: Config{StaticDir: dir, EnvLabel: label}}
			a.routes()
			w := httptest.NewRecorder()
			a.ServeHTTP(w, httptest.NewRequest("GET", "/favicon.svg", nil))
			if w.Code != 200 || w.Body.String() != want {
				t.Fatalf("favicon response: %d %q, want %q", w.Code, w.Body.String(), want)
			}
		})
	}
}
