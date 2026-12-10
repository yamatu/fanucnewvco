package config

import (
	"log"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

var Redis *redis.Client

// ConnectRedis initializes a tuned global Redis client with connection pooling
// and tight timeouts so cache lookups never stall API goroutines.
func ConnectRedis() {
	addr := strings.TrimSpace(os.Getenv("REDIS_ADDR"))
	if addr == "" {
		log.Println("REDIS_ADDR not set, Redis features disabled")
		Redis = nil
		return
	}

	password := os.Getenv("REDIS_PASSWORD")
	db := 0
	if dbStr := strings.TrimSpace(os.Getenv("REDIS_DB")); dbStr != "" {
		if v, err := strconv.Atoi(dbStr); err == nil {
			db = v
		}
	}

	Redis = redis.NewClient(&redis.Options{
		Addr:         addr,
		Password:     password,
		DB:           db,
		PoolSize:     32,
		MinIdleConns: 6,
		DialTimeout:  2 * time.Second,
		ReadTimeout:  400 * time.Millisecond,
		WriteTimeout: 400 * time.Millisecond,
		PoolTimeout:  1 * time.Second,
	})
}

func GetRedis() *redis.Client {
	return Redis
}
