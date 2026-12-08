const name = document.querySelector('#name');
const result = document.querySelector('#result');
document.querySelector('#reserve').addEventListener('click', () => {
  const borrower = name.value.trim();
  result.textContent = borrower
    ? `Reservasi demo untuk ${borrower} berhasil. Tidak ada data dikirim ke server.`
    : 'Isi nama peminjam terlebih dahulu.';
});
