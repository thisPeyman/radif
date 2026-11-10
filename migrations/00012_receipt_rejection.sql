-- +goose Up
ALTER TABLE orders ADD COLUMN receipt_rejection_reason TEXT NOT NULL DEFAULT '', ADD COLUMN final_receipt_rejection_reason TEXT NOT NULL DEFAULT '';
