function trusted(value, hosts) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || !hosts.includes(url.host))
    throw Error('Invalid media origin');
  return url;
}

async function preview(product, res) {
  const url = trusted(product.previewUrl || product.thumbnailUrl, ['res.cloudinary.com','i.postimg.cc']);
  if (!/\.(jpg|jpeg|png|webp)$/i.test(url.pathname) || url.search ||
      (url.host === 'res.cloudinary.com' && !/\/image\/upload\/(?:[^/]*,)?pg_1(?:,|\/)/.test(url.pathname)))
    throw Error('Unsupported preview');
  const response = await fetch(url, {redirect:'error'});
  const size = Number(response.headers.get('content-length'));
  if (response.status !== 200 || !(size > 0 && size <= 4*1024*1024)) throw Error('Invalid preview');
  const bytes = Buffer.from(await response.arrayBuffer());
  const type = bytes.subarray(0,3).toString('hex') === 'ffd8ff' ? 'jpeg' :
    bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a' ? 'png' :
    bytes.subarray(0,4).toString() === 'RIFF' && bytes.subarray(8,12).toString() === 'WEBP' ? 'webp' : null;
  if (!type || bytes.includes(Buffer.from('%PDF-'))) throw Error('Invalid preview');
  res.set({'Cache-Control':'public, max-age=600','X-Content-Type-Options':'nosniff'}).type('image/'+type).send(bytes);
}

module.exports = {preview};
