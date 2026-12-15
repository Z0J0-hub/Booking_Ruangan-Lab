import test from 'node:test';
import assert from 'node:assert/strict';
import { inputLimit, readCapacity, readInput, readNewPassword } from './inputPolicy.ts';

test('every text field rejects oversized input before trimming or sending requests', () => {
  for (const field of ['email', 'password', 'username', 'full_name', 'phone', 'student_id', 'purpose', 'reason', 'name', 'location', 'description']) {
    const maximum = inputLimit(field);
    assert.throws(() => readInput(field, 'x'.repeat(maximum + 1)), /maksimal/);
    assert.throws(() => readInput(field, ' '.repeat(maximum + 1)), /maksimal/);
  }
  assert.equal(readInput('purpose', 'x'.repeat(300)).length, 300);
  assert.equal(readInput('reason', 'x'.repeat(300)).length, 300);
  assert.equal(readInput('description', ''), '');
});

test('required fields reject whitespace, preserve password bytes, and validate account data', () => {
  for (const field of ['email', 'username', 'full_name', 'purpose', 'reason', 'name', 'location']) {
    assert.throws(() => readInput(field, ' \n '), /wajib/);
  }
  assert.equal(readInput('purpose', ' Diskusi\nkelompok '), 'Diskusi\nkelompok');
  assert.equal(readNewPassword(' password '), ' password ');
  assert.throws(() => readNewPassword('short'), /minimal/);
  assert.throws(() => readInput('email', 'not-an-email'), /Format/);
  assert.throws(() => readInput('phone', 'not-a-phone'), /Telepon/);
  assert.throws(() => readInput('student_id', 'NIM dengan spasi'), /NIM/);
  assert.throws(() => readInput('purpose', 'text' + String.fromCharCode(0)), /karakter/);
});

test('capacity rejects fractional, nonfinite, and out-of-range values', () => {
  for (const value of [0, -1, 501, 1.5, NaN, Infinity]) assert.throws(() => readCapacity(value));
  assert.equal(readCapacity(1), 1);
  assert.equal(readCapacity(500), 500);
});
